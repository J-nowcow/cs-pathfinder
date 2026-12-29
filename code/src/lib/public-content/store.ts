import { createHmac, randomUUID } from 'node:crypto'
import { PUBLIC_FORMAT, type PublicContent } from './model'

function settings() {
  const url = process.env.PUBLIC_CONTENT_REDIS_URL
  const token = process.env.PUBLIC_CONTENT_REDIS_TOKEN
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
  `, 3, pointer(), payload(version), legacyLinks(), fence, JSON.stringify(content), version,
    ...links.map(([kind, value]) => linkDigest(kind, value)))
  if (changed !== 1) throw new Error('Public content publication superseded')
}

let remembered: { version: string; content: Promise<PublicContent | null> } | undefined

export async function readPublicContent(): Promise<PublicContent | null> {
  if (!publicContentEnabled()) return null
  // The shared authority is checked every request. In-process reuse is only a bandwidth optimization.
  const version = await redis<string | null>('GET', pointer())
  if (!version?.startsWith('ready:')) {
    remembered = undefined
    return null
  }
  if (remembered?.version !== version) {
    const content = redis<string | null>('GET', payload(version)).then((raw) => {
      if (!raw) return null
      const parsed = JSON.parse(raw) as PublicContent
      if (parsed.format !== PUBLIC_FORMAT) throw new Error('Public content format mismatch')
      return parsed
    })
    remembered = { version, content }
  }
  const read = remembered
  try {
    const content = await read.content
    if (!content && remembered === read) remembered = undefined
    return content
  } catch (error) {
    if (remembered === read) remembered = undefined
    throw error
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
