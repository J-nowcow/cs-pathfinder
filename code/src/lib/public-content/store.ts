import { createHash, createHmac, randomUUID } from 'node:crypto'
import { promisify } from 'node:util'
import { gzip, gunzip } from 'node:zlib'
import { PUBLIC_FORMAT, type PublicContent } from './model'
import { byPublication } from './derived'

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
  if (content.format !== PUBLIC_FORMAT) return null
  return content
}

let parsedSettings: {
  url: string
  token: string
  tokenHash: string
  namespace: string
  managed: boolean
  endpoint: URL
  prefix: string
} | undefined

function settings() {
  const managedUrl = process.env.PUBLIC_CONTENT_KV_REST_API_URL
  const managedToken = process.env.PUBLIC_CONTENT_KV_REST_API_TOKEN
  const production = process.env.VERCEL_ENV === 'production'
  const managed = production || managedUrl !== undefined || managedToken !== undefined
  const url = managed ? managedUrl : process.env.PUBLIC_CONTENT_REDIS_URL
  const token = managed ? managedToken : process.env.PUBLIC_CONTENT_REDIS_TOKEN
  const namespace = production ? 'starskein-production-v1' : process.env.PUBLIC_CONTENT_NAMESPACE
  if (parsedSettings && parsedSettings.url === url && parsedSettings.token === token
      && parsedSettings.namespace === namespace && parsedSettings.managed === managed) return parsedSettings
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
  parsedSettings = { url, endpoint, token, tokenHash: createHash('sha256').update(token).digest('hex'),
    namespace, managed, prefix: '{' + namespace + ':public}:' }
  return parsedSettings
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
const leasedPrefix = 'ready:leased-v1:'
const leaseMs = 750

// Keep this bound across every writer version that can see a v1 generation.
export const PUBLIC_LEASE_DRAIN_MS = 1_500
const fullDrainReadMs = PUBLIC_LEASE_DRAIN_MS - 100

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

function indexSignature(digests: string[], token: string, version: string) {
  return createHmac('sha256', token).update('direct-index-v1\n').update(version)
    .update('\n').update(digests.join('\n')).digest('hex')
}

const directIndexes = new WeakMap<PublicContent, {
  tokenHash: string
  version: string
  digests: Set<string> | null
}>()

function validatedDirectIndex(snapshot: PublicContent, version: string, { token, tokenHash }: ReturnType<typeof settings>) {
  const previous = directIndexes.get(snapshot)
  if (previous?.tokenHash === tokenHash && previous.version === version) return previous.digests
  const manifest = snapshot.directLinks
  const digests = manifest && Array.isArray(manifest.digests)
    && manifest.digests.every((digest) => typeof digest === 'string' && /^[0-9a-f]{64}$/.test(digest))
    && indexSignature(manifest.digests, token, version) === manifest.signature
    ? new Set(manifest.digests) : null
  directIndexes.set(snapshot, { tokenHash, version, digests })
  return digests
}

export async function mayHaveDirectLink(kind: LinkKind, value: string, snapshot?: PublicContent) {
  const digest = linkDigest(kind, value)
  if (process.env.PUBLIC_CONTENT_DIRECT_INDEX === '1') {
    const authority = snapshot && processCache.starskeinPublicSnapshotCache?.observed.get(snapshot)
    if (!snapshot || !leaseValid(authority) || !authority.version) return true
    const index = validatedDirectIndex(snapshot, authority.version, settings())
    return !index || !leaseValid(authority) || index.has(digest)
  }
  if (process.env.PUBLIC_CONTENT_READ_LEASE === '1') return requestBatches().link(digest)
  return await redis<number>('SISMEMBER', legacyLinks(), digest) === 1
}

export async function writePublicContent(
  fence: string, content: PublicContent, links: Array<[LinkKind, string]>,
  leased = false,
  indexed = false,
) {
  const version = (leased ? leasedPrefix : 'ready:') + randomUUID()
  const digests = links.map(([kind, value]) => linkDigest(kind, value))
  const config = settings()
  const document = indexed
    ? { ...content, directLinks: { signature: indexSignature(digests, config.token, version), digests } }
    : content
  const changed = await redis<number>('EVAL', `
    if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
    redis.call('SET', KEYS[2], ARGV[2])
    redis.call('DEL', KEYS[3])
    for index = 4, #ARGV do
      redis.call('SADD', KEYS[3], ARGV[index])
    end
    redis.call('SET', KEYS[1], ARGV[3])
    return 1
  `, 3, pointer(), payload(version), legacyLinks(), fence, await encodeContent(document), version, ...digests)
  if (changed !== 1) throw new Error('Public content publication superseded')
}

type SnapshotRead = Promise<PublicContent | null>
type CheckStart = {
  monotonic: number
  wall: number
}
type BoardSample = { snapshot: PublicContent; counts: Map<string, number> }
type Authority = CheckStart & { version: string | null; board?: BoardSample }
type SnapshotCache = {
  endpoint: string
  tokenHash: string
  prefix: string
  latest?: { version: string; content: SnapshotRead }
  pending: Map<string, SnapshotRead>
  authority?: Authority
  checking?: CheckStart & { result: Promise<Authority> }
  observed: WeakMap<PublicContent, Authority>
  boardSource?: { snapshot: PublicContent; version: string }
}

// Next may load the store in multiple bundles in one Node runtime.
const processCache = globalThis as typeof globalThis & { starskeinPublicSnapshotCache?: SnapshotCache }

function withinLease(check: CheckStart) {
  const elapsed = Date.now() - check.wall
  const monotonicElapsed = performance.now() - check.monotonic
  const window = readWindowMs()
  return elapsed >= 0 && elapsed < window && monotonicElapsed >= 0 && monotonicElapsed < window
}

function readWindowMs() {
  // Only an already guarded leased publication can authorize this window.
  // Reuse the drain required of every v1 writer, including earlier releases.
  return confirmedPublicViews() && process.env.PUBLIC_CONTENT_FULL_DRAIN_READS === '1'
    && process.env.PUBLIC_CONTENT_READ_LEASE === '1' && process.env.PUBLIC_CONTENT_DIRECT_INDEX === '1'
    ? fullDrainReadMs : leaseMs
}

function leaseValid(check: Authority | undefined): check is Authority {
  return Boolean(check?.version?.startsWith(leasedPrefix) && withinLease(check))
}

async function checkAuthority(
  start = { monotonic: performance.now(), wall: Date.now() },
  source?: SnapshotCache['boardSource'],
): Promise<Authority> {
  if (source && confirmedPublicViews()) {
    const sample = viewSample(source.snapshot)
    if (sample.ids.length > 0 && sample.ids.length <= maxConfirmedSample
      && start.monotonic - sample.lastRequested < 2 * readWindowMs()) {
      const [version, ...counts] = await redis<Array<string | null>>(
        'MGET', pointer(), ...sample.ids.map((id) => key('views:' + id)),
      )
      const board = version === source.version
        ? { snapshot: source.snapshot, counts: toViewMap(sample.ids, counts) } : undefined
      return { ...start, version, board }
    }
  }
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
  const checking = { ...start, result: checkAuthority(start, cache.boardSource) }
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
  if (!publicContentEnabled()) return null
  const config = settings()
  const endpoint = config.endpoint.href
  const { tokenHash } = config
  let cache = processCache.starskeinPublicSnapshotCache
  if (!cache || cache.endpoint !== endpoint || cache.prefix !== config.prefix || cache.tokenHash !== tokenHash) {
    cache = { endpoint, prefix: config.prefix, tokenHash, pending: new Map(), observed: new WeakMap() }
    processCache.starskeinPublicSnapshotCache = cache
  }
  const authority = await (fresh ? checkAuthority() : currentAuthority(cache))
  const { version } = authority
  if (!version?.startsWith('ready:')) {
    cache.latest = undefined
    cache.boardSource = undefined
    return null
  }
  if (cache.latest?.version === version) return observe(cache, authority, await cache.latest.content)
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
    return observe(cache, authority, snapshot)
  } catch (error) {
    if (cache.latest === read) cache.latest = undefined
    throw error
  } finally {
    if (cache.pending.get(version) === content) cache.pending.delete(version)
  }
}

function observe(cache: SnapshotCache, authority: Authority, snapshot: PublicContent | null) {
  // A delayed pointer or payload can complete after a writer has drained leases.
  if (authority.version?.startsWith(leasedPrefix) && !leaseValid(authority)) return null
  if (snapshot && leaseValid(authority)
      && authority.monotonic >= (cache.observed.get(snapshot)?.monotonic ?? -Infinity)) {
    cache.observed.set(snapshot, authority)
    if (confirmedPublicViews() && authority.version) {
      cache.boardSource = { snapshot, version: authority.version }
      if (authority.board?.snapshot === snapshot) {
        const sample = viewSample(snapshot)
        if (authority.monotonic >= sample.started) {
          sample.started = authority.monotonic
          sample.result = Promise.resolve(authority.board.counts)
        }
      }
    }
  }
  return snapshot
}

export const PUBLIC_VIEW_RECEIPT = 'x-starskein-confirmed-view'

export function confirmedPublicViews(): boolean {
  return publicContentEnabled() && process.env.PUBLIC_CONTENT_CONFIRMED_VIEWS === '1'
}

export async function confirmPublicTreeView(id: string) {
  const batches = requestBatches()
  return process.env.PUBLIC_CONTENT_CONFIRMED_VIEW_PAIRS === '1'
    ? batches.confirmedViewPair(id) : batches.confirmedView(id)
}

export async function recordPublicTreeView(id: string) {
  if (experimentalViews() && !confirmedPublicViews()) {
    await requestBatches().delayedView(id)
  } else if (process.env.PUBLIC_CONTENT_READ_LEASE === '1') {
    await requestBatches().view(id)
  } else {
    await redis('INCR', key('views:' + id))
  }
}

export async function publicTreeViews(id: string, snapshot?: PublicContent) {
  if (snapshot && experimentalViews()) return (await sampledViews(snapshot)).get(id) ?? 0
  if (process.env.PUBLIC_CONTENT_READ_LEASE === '1') return requestBatches().count(id)
  return readView(id)
}

export async function publicBoardViews(ids: string[], snapshot?: PublicContent): Promise<number[]> {
  if (!ids.length) return []
  const sampled = confirmedPublicViews()
    ? snapshot && snapshot.daily.length <= maxConfirmedSample
    : experimentalViews()
  if (snapshot && sampled) {
    const counts = await sampledViews(snapshot)
    return ids.map((id) => counts.get(id) ?? 0)
  }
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

const maxConfirmedSample = 128
const viewFlushMs = 250
const confirmedPairMs = 4

function experimentalViews() {
  return process.env.PUBLIC_CONTENT_EXPERIMENTAL_VIEWS === '1'
}

const viewSample = byPublication(({ daily }) => ({
  ids: daily.map(({ id }) => id),
  started: -Infinity,
  lastRequested: -Infinity,
  result: undefined as Promise<Map<string, number>> | undefined,
}))

function toViewMap(ids: string[], counts: Array<string | number | null>) {
  return new Map(ids.map((id, i) => [id, Number(counts[i]) || 0]))
}

function sampledViews(snapshot: PublicContent) {
  const sample = viewSample(snapshot)
  const started = performance.now()
  sample.lastRequested = started
  if (sample.result && started - sample.started < readWindowMs()) return sample.result
  const result = readBoardViews(sample.ids)
    .then((counts) => toViewMap(sample.ids, counts))
    .catch((error: unknown) => {
      if (sample.result === result) sample.result = undefined
      throw error
    })
  sample.started = started
  sample.result = result
  return result
}

function viewIncrements(delayMs?: number, pair = false) {
  const waiting = new Map<string, {
    requests: BatchRequest<number>[]
    pair?: { until: number; flush: () => void }
  }>()
  return (id: string) => new Promise<number>((resolve, reject) => {
    const active = waiting.get(id)
    if (active) {
      if (!active.pair || performance.now() < active.pair.until) {
        active.requests.push({ resolve, reject })
        active.pair?.flush()
        return
      }
      active.pair.flush()
    }
    const requests = [{ resolve, reject }]
    const flush = async () => {
      waiting.delete(id)
      try {
        const total = requests.length === 1
          ? await redis<number>('INCR', key('views:' + id))
          : await redis<number>('INCRBY', key('views:' + id), requests.length)
        if (!Number.isSafeInteger(total) || total < requests.length) {
          throw new Error('Invalid public view acknowledgement')
        }
        for (const [index, request] of requests.entries()) {
          request.resolve(total - requests.length + index + 1)
        }
      } catch (error) {
        // An ambiguous write must not be retried and counted twice.
        for (const request of requests) request.reject(error)
      }
    }
    if (delayMs === undefined) {
      waiting.set(id, { requests })
      setImmediate(flush)
    } else {
      const until = performance.now() + delayMs
      const timer = setTimeout(flush, delayMs)
      const partner = pair ? { until, flush: () => {
        clearTimeout(timer)
        void flush()
      } } : undefined
      waiting.set(id, { requests, pair: partner })
    }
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
    view: viewIncrements(2),
    delayedView: viewIncrements(viewFlushMs),
    confirmedView: viewIncrements(),
    confirmedViewPair: viewIncrements(confirmedPairMs, true),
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
