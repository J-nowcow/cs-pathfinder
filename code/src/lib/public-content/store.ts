import { createHash, createHmac, randomUUID } from 'node:crypto'
import { promisify } from 'node:util'
import { gzip, gunzip } from 'node:zlib'
import { PUBLIC_FORMAT, type PublicContent } from './model'

const gzipContent = promisify(gzip)
const gunzipContent = promisify(gunzip)
const gzipPrefix = 'gzip:'
const maxContentBytes = 32 * 1024 * 1024

async function encodeContent(content: PublicContent) {
  const serialized = JSON.stringify(content)
  if (process.env.PUBLIC_CONTENT_COMPRESS !== '1') return serialized
  const compressed = await gzipContent(serialized)
  return gzipPrefix + compressed.toString('base64')
}

async function decodeContent(stored: string) {
  const serialized = stored.startsWith(gzipPrefix)
    ? (await gunzipContent(Buffer.from(stored.slice(gzipPrefix.length), 'base64'), { maxOutputLength: maxContentBytes })).toString('utf8')
    : stored
  const content = JSON.parse(serialized) as PublicContent
  if (content.format !== PUBLIC_FORMAT) throw new Error('Public content format mismatch')
  return content
}

function settings() {
  const managedUrl = process.env.PUBLIC_CONTENT_KV_REST_API_URL
  const managedToken = process.env.PUBLIC_CONTENT_KV_REST_API_TOKEN
  const production = process.env.VERCEL_ENV === 'production'
  const managed = production || managedUrl !== undefined || managedToken !== undefined
  const url = managed ? managedUrl : process.env.PUBLIC_CONTENT_REDIS_URL
  const token = managed ? managedToken : process.env.PUBLIC_CONTENT_REDIS_TOKEN
  const namespace = production ? 'starskein-production-v1' : process.env.PUBLIC_CONTENT_NAMESPACE
  if (!url || !token || !namespace || !/^[a-zA-Z0-9_-]+$/.test(namespace)) {
    throw new Error('Incomplete public content store configuration')
  }
  let endpoint: URL
  try {
    endpoint = new URL(url)
  } catch {
    throw new Error('Invalid public content store endpoint')
  }
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(endpoint.hostname)
  const validProtocol = endpoint.protocol === 'https:' ||
    (!managed && loopback && endpoint.protocol === 'http:')
  if (!validProtocol || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
    throw new Error('Invalid public content store endpoint')
  }
  return { endpoint, token, prefix: '{' + namespace + ':public}:' }
}

export function publicContentEnabled(): boolean {
  return process.env.PUBLIC_CONTENT_ENABLED === '1' && process.env.VERCEL_ENV !== 'preview'
}

async function redis<T>(...command: Array<string | number>): Promise<T> {
  const config = settings()
  try {
    const res = await fetch(config.endpoint, {
      method: 'POST',
      cache: 'no-store',
      redirect: 'error',
      headers: { authorization: 'Bearer ' + config.token, 'content-type': 'application/json' },
      body: JSON.stringify(command),
      signal: AbortSignal.timeout(4_000),
    })
    if (!res.ok) throw new Error()
    const reply = await res.json() as { result?: T; error?: string }
    if (!('result' in reply) || reply.error) throw new Error()
    return reply.result as T
  } catch {
    throw new Error('Public content store request failed')
  }
}

function key(name: string) {
  return settings().prefix + name
}

const pointer = () => key('pointer')
const payload = (version: string) => key('content:' + version)

export async function fencePublicContent(): Promise<string> {
  const fence = 'fenced:' + randomUUID()
  // Delete the previous payload in the same storage operation that revokes it.
  await redis('EVAL', `
    local old = redis.call('GET', KEYS[1])
    redis.call('SET', KEYS[1], ARGV[1])
    if old and string.sub(old, 1, 6) == 'ready:' then
      redis.call('DEL', ARGV[2] .. old)
    end
    return 1
  `, 1, pointer(), fence, key('content:'))
  return fence
}

type LinkKind = 'node' | 'share'

function linkDigest(kind: LinkKind, value: string) {
  const config = settings()
  return createHmac('sha256', config.token).update(kind + ':' + value.toLowerCase()).digest('hex')
}

const legacyLinks = () => key('direct-link-digests')

export async function registerDirectLinks(links: Array<[LinkKind, string]>) {
  if (links.length) await redis('SADD', legacyLinks(), ...links.map(([kind, value]) => linkDigest(kind, value)))
}

export async function mayHaveDirectLink(kind: LinkKind, value: string) {
  return await redis<number>('SISMEMBER', legacyLinks(), linkDigest(kind, value)) === 1
}

export async function writePublicContent(
  fence: string, content: PublicContent, links: Array<[LinkKind, string]>,
) {
  const version = 'ready:' + randomUUID()
  const changed = await redis<number>('EVAL', `
    if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
    redis.call('SET', KEYS[2], ARGV[2])
    redis.call('DEL', KEYS[3])
    for index = 4, #ARGV do
      redis.call('SADD', KEYS[3], ARGV[index])
    end
    redis.call('SET', KEYS[1], ARGV[3])
    return 1
  `, 3, pointer(), payload(version), legacyLinks(), fence, await encodeContent(content), version,
    ...links.map(([kind, value]) => linkDigest(kind, value)))
  if (changed !== 1) throw new Error('Public content publication superseded')
}

type SnapshotRead = Promise<PublicContent | null>
type SnapshotCache = {
  endpoint: string
  tokenHash: string
  prefix: string
  latest?: { version: string; content: SnapshotRead }
  pending: Map<string, SnapshotRead>
}

// Next may load the store in multiple bundles in one Node runtime.
const processCache = globalThis as typeof globalThis & { starskeinPublicSnapshotCache?: SnapshotCache }

export async function readPublicContent(): Promise<PublicContent | null> {
  if (!publicContentEnabled()) return null
  const config = settings()
  const endpoint = config.endpoint.href
  const tokenHash = createHash('sha256').update(config.token).digest('hex')
  let cache = processCache.starskeinPublicSnapshotCache
  if (!cache || cache.endpoint !== endpoint || cache.prefix !== config.prefix || cache.tokenHash !== tokenHash) {
    cache = { endpoint, prefix: config.prefix, tokenHash, pending: new Map() }
    processCache.starskeinPublicSnapshotCache = cache
  }
  // The shared authority is checked every request. In-process reuse is only a bandwidth optimization.
  const version = await redis<string | null>('GET', pointer())
  if (!version?.startsWith('ready:')) {
    cache.latest = undefined
    return null
  }
  if (cache.latest?.version === version) return cache.latest.content
  let content = cache.pending.get(version)
  if (!content) {
    content = redis<string | null>('GET', payload(version)).then((raw) => raw ? decodeContent(raw) : null)
    cache.pending.set(version, content)
  }
  const read = { version, content }
  cache.latest = read
  try {
    const snapshot = await content
    if (!snapshot && cache.latest === read) cache.latest = undefined
    return snapshot
  } catch (error) {
    if (cache.latest === read) cache.latest = undefined
    throw error
  } finally {
    if (cache.pending.get(version) === content) cache.pending.delete(version)
  }
}

export async function recordPublicTreeView(id: string) {
  await redis('INCR', key('views:' + id))
}

export async function publicTreeViews(id: string) {
  return Number(await redis<string | null>('GET', key('views:' + id))) || 0
}

export async function publicBoardViews(ids: string[]): Promise<number[]> {
  if (!ids.length) return []
  const counts = await redis<Array<string | null>>('MGET', ...ids.map((id) => key('views:' + id)))
  return counts.map((count) => Number(count) || 0)
}

export async function claimBoundaryRefresh(date: string) {
  return await redis<string | null>('SET', key('rollover:' + date), '1', 'NX', 'PX', 30_000) === 'OK'
}
