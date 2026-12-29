import { createHmac, randomUUID } from 'node:crypto'
import { promisify } from 'node:util'
import { gzip, gunzip } from 'node:zlib'
import { PUBLIC_FORMAT, type PublicContent } from './model'

const gzipContent = promisify(gzip)
const gunzipContent = promisify(gunzip)
const gzipPrefix = 'gzip:'

async function encodeContent(content: PublicContent) {
  const serialized = JSON.stringify(content)
  if (process.env.PUBLIC_CONTENT_COMPRESS !== '1') return serialized
  const compressed = await gzipContent(serialized)
  return gzipPrefix + compressed.toString('base64')
}

async function decodeContent(stored: string) {
  const serialized = stored.startsWith(gzipPrefix)
    ? (await gunzipContent(Buffer.from(stored.slice(gzipPrefix.length), 'base64'))).toString('utf8')
    : stored
  const content = JSON.parse(serialized) as PublicContent
  if (content.format !== PUBLIC_FORMAT) throw new Error('Public content format mismatch')
  return content
}

function settings() {
  const restUrl = process.env.PUBLIC_CONTENT_KV_REST_API_URL
  const restToken = process.env.PUBLIC_CONTENT_KV_REST_API_TOKEN
  const useRest = restUrl !== undefined || restToken !== undefined
  const legacyUrl = process.env.PUBLIC_CONTENT_REDIS_URL
  // Earlier deployments used this name for HTTPS. Ignore raw Redis DSNs.
  const url = useRest ? restUrl : /^https?:\/\//i.test(legacyUrl ?? '') ? legacyUrl : undefined
  const token = useRest ? restToken : url ? process.env.PUBLIC_CONTENT_REDIS_TOKEN : undefined
  const namespace = process.env.PUBLIC_CONTENT_NAMESPACE
  if (!url && !token && !namespace) return null
  if (!url || !token || !namespace || !/^[a-zA-Z0-9_-]+$/.test(namespace)) {
    throw new Error('Incomplete public content store configuration')
  }
  const endpoint = new URL(url)
  if (endpoint.protocol !== 'https:' &&
      !(endpoint.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(endpoint.hostname))) {
    throw new Error('Public content store requires HTTPS')
  }
  return { endpoint, token, prefix: '{' + namespace + ':public}:' }
}

export function publicContentEnabled(): boolean {
  return settings() !== null
}

async function redis<T>(...command: Array<string | number>): Promise<T> {
  const config = settings()
  if (!config) throw new Error('Public content store is disabled')
  const res = await fetch(config.endpoint, {
    method: 'POST',
    cache: 'no-store',
    redirect: 'error',
    headers: { authorization: 'Bearer ' + config.token, 'content-type': 'application/json' },
    body: JSON.stringify(command),
    signal: AbortSignal.timeout(4_000),
  })
  if (!res.ok) throw new Error('Public content store request failed')
  const reply = await res.json() as { result?: T; error?: string }
  if (!('result' in reply)) throw new Error('Public content store command failed')
  return reply.result as T
}

function key(name: string) {
  return settings()?.prefix + name
}

const pointer = () => key('pointer')
const payload = (version: string) => key('content:' + version)
const leasedPrefix = 'ready:leased-v1:'
const leaseMs = 750

// Keep this bound across every writer version that can see a v1 generation.
export const PUBLIC_LEASE_DRAIN_MS = 1_500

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
  if (!config) throw new Error('Public content store is disabled')
  return createHmac('sha256', config.token).update(kind + ':' + value.toLowerCase()).digest('hex')
}

const legacyLinks = () => key('direct-link-digests')

export async function registerDirectLinks(links: Array<[LinkKind, string]>) {
  if (links.length) await redis('SADD', legacyLinks(), ...links.map(([kind, value]) => linkDigest(kind, value)))
}

export async function mayHaveDirectLink(kind: LinkKind, value: string) {
  const digest = linkDigest(kind, value)
  if (process.env.PUBLIC_CONTENT_READ_LEASE === '1') return requestBatches().link(digest)
  return await redis<number>('SISMEMBER', legacyLinks(), digest) === 1
}

export async function writePublicContent(
  fence: string, content: PublicContent, links: Array<[LinkKind, string]>,
  leased = false,
) {
  const version = (leased ? leasedPrefix : 'ready:') + randomUUID()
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
type CheckStart = {
  monotonic: number
  wall: number
}
type Authority = CheckStart & { version: string | null }
type SnapshotCache = {
  endpoint: string
  token: string
  prefix: string
  latest?: { version: string; content: SnapshotRead }
  pending: Map<string, SnapshotRead>
  authority?: Authority
  checking?: CheckStart & { result: Promise<Authority> }
}

// Next may load the store in multiple bundles in one Node runtime.
const processCache = globalThis as typeof globalThis & { starskeinPublicSnapshotCache?: SnapshotCache }

function withinLease(check: CheckStart) {
  const elapsed = Date.now() - check.wall
  return elapsed >= 0 && elapsed < leaseMs && performance.now() - check.monotonic < leaseMs
}

function leaseValid(check: Authority | undefined): check is Authority {
  return Boolean(check?.version?.startsWith(leasedPrefix) && withinLease(check))
}

async function checkAuthority(start = { monotonic: performance.now(), wall: Date.now() }): Promise<Authority> {
  const version = await redis<string | null>('GET', pointer())
  return { ...start, version }
}

async function currentAuthority(cache: SnapshotCache): Promise<Authority> {
  if (process.env.PUBLIC_CONTENT_READ_LEASE !== '1') return checkAuthority()
  if (leaseValid(cache.authority)) return cache.authority
  if (cache.checking && withinLease(cache.checking)) {
    const shared = await cache.checking.result
    // A caller joining after dispatch can only reuse an authorized lease.
    return leaseValid(shared) ? shared : checkAuthority()
  }
  const start = { monotonic: performance.now(), wall: Date.now() }
  const checking = { ...start, result: checkAuthority(start) }
  cache.checking = checking
  try {
    const result = await checking.result
    if (cache.checking === checking) cache.authority = leaseValid(result) ? result : undefined
    return result
  } finally {
    if (cache.checking === checking) cache.checking = undefined
  }
}

export async function readPublicContent({ fresh = false } = {}): Promise<PublicContent | null> {
  const config = settings()
  if (!config) return null
  const endpoint = config.endpoint.href
  let cache = processCache.starskeinPublicSnapshotCache
  if (!cache || cache.endpoint !== endpoint || cache.prefix !== config.prefix || cache.token !== config.token) {
    cache = { endpoint, prefix: config.prefix, token: config.token, pending: new Map() }
    processCache.starskeinPublicSnapshotCache = cache
  }
  const { version } = await (fresh ? checkAuthority() : currentAuthority(cache))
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
  if (process.env.PUBLIC_CONTENT_READ_LEASE === '1') {
    await requestBatches().view(id)
  } else {
    await redis('INCR', key('views:' + id))
  }
}

export async function publicTreeViews(id: string) {
  if (process.env.PUBLIC_CONTENT_READ_LEASE === '1') return requestBatches().count(id)
  return readView(id)
}

export async function publicBoardViews(ids: string[]): Promise<number[]> {
  if (process.env.PUBLIC_CONTENT_READ_LEASE === '1') return Promise.all(ids.map(requestBatches().count))
  return readBoardViews(ids)
}

async function readView(id: string) {
  return Number(await redis<string | null>('GET', key('views:' + id))) || 0
}

async function readBoardViews(ids: string[]): Promise<number[]> {
  if (!ids.length) return []
  const counts = await redis<Array<string | null>>('MGET', ...ids.map((id) => key('views:' + id)))
  return counts.map((count) => Number(count) || 0)
}

type BatchRequest<T> = { resolve: (value: T) => void; reject: (error: unknown) => void }

function batchRequests<T>(run: (keys: string[]) => Promise<T[]>) {
  let waiting: Map<string, BatchRequest<T>[]> | undefined

  async function flush(batch: Map<string, BatchRequest<T>[]>) {
    if (waiting === batch) waiting = undefined
    try {
      const results = await run([...batch.keys()])
      if (results.length !== batch.size) throw new Error('Public content store returned an incomplete batch')
      for (const [i, requests] of [...batch.values()].entries()) {
        for (const request of requests) request.resolve(results[i])
      }
    } catch (error) {
      for (const requests of batch.values()) {
        for (const request of requests) request.reject(error)
      }
    }
  }

  return (id: string) => new Promise<T>((resolve, reject) => {
    if (!waiting) {
      const batch = new Map<string, BatchRequest<T>[]>()
      waiting = batch
      setTimeout(() => { void flush(batch) }, 2)
    }
    const requests = waiting.get(id) ?? []
    requests.push({ resolve, reject })
    waiting.set(id, requests)
  })
}

function viewIncrements() {
  const waiting = new Map<string, BatchRequest<void>[]>()
  return (id: string) => new Promise<void>((resolve, reject) => {
    const active = waiting.get(id)
    if (active) {
      active.push({ resolve, reject })
      return
    }
    const requests = [{ resolve, reject }]
    waiting.set(id, requests)
    setTimeout(async () => {
      waiting.delete(id)
      try {
        if (requests.length === 1) await redis('INCR', key('views:' + id))
        else await redis('INCRBY', key('views:' + id), requests.length)
        for (const request of requests) request.resolve()
      } catch (error) {
        // An ambiguous write must not be retried and counted twice.
        for (const request of requests) request.reject(error)
      }
    }, 2)
  })
}

function createBatches() {
  return {
    count: batchRequests(async (ids) => ids.length === 1 ? [await readView(ids[0])] : readBoardViews(ids)),
    link: batchRequests(async (digests) => {
      // A cohort contains requests admitted before dispatch. Sharing a
      // finished negative result would hide new direct links.
      if (digests.length === 1) {
        return [await redis<number>('SISMEMBER', legacyLinks(), digests[0]) === 1]
      }
      return (await redis<number[]>('SMISMEMBER', legacyLinks(), ...digests)).map((found) => found === 1)
    }),
    view: viewIncrements(),
  }
}

const processBatches = globalThis as typeof globalThis & {
  starskeinPublicBatches?: ReturnType<typeof createBatches>
}

function requestBatches() {
  return processBatches.starskeinPublicBatches ??= createBatches()
}

export async function claimBoundaryRefresh(date: string) {
  return await redis<string | null>('SET', key('rollover:' + date), '1', 'NX', 'PX', 30_000) === 'OK'
}
