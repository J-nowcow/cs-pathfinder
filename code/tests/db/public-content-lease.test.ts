import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createHmac } from 'node:crypto'
import { PUBLIC_FORMAT, type PublicContent } from '@/lib/public-content/model'
import {
  confirmPublicTreeView, mayHaveDirectLink, publicBoardViews, publicTreeViews, readPublicContent, recordPublicTreeView,
} from '@/lib/public-content/store'

const snapshot = { format: PUBLIC_FORMAT, builtFor: '2026-12-29', daily: [] }
const version = 'ready:leased-v1:edition'
const response = (result: unknown) => Response.json({ result })

let namespace = 0

beforeEach(() => {
  vi.stubEnv('PUBLIC_CONTENT_ENABLED', '1')
  vi.stubEnv('VERCEL_ENV', undefined)
  vi.stubEnv('PUBLIC_CONTENT_KV_REST_API_URL', 'https://redis.example.test')
  vi.stubEnv('PUBLIC_CONTENT_KV_REST_API_TOKEN', 'fixture')
  vi.stubEnv('PUBLIC_CONTENT_REDIS_URL', 'rediss://example.invalid')
  vi.stubEnv('PUBLIC_CONTENT_NAMESPACE', `test-${++namespace}`)
  vi.stubEnv('PUBLIC_CONTENT_READ_LEASE', '1')
  vi.useFakeTimers({ toFake: ['Date', 'performance'] })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('public snapshot authority', () => {
  it('uses the REST configuration and reuses leased pointers until the deadline', async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(response(version))
      .mockResolvedValueOnce(response(JSON.stringify(snapshot)))
      .mockResolvedValueOnce(response('fenced:next'))
    vi.stubGlobal('fetch', fetcher)
    expect(await Promise.all([readPublicContent(), readPublicContent()])).toEqual([snapshot, snapshot])
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(fetcher.mock.calls[0][0]).toEqual(new URL('https://redis.example.test'))
    vi.advanceTimersByTime(749)
    expect(await readPublicContent()).toEqual(snapshot)
    vi.advanceTimersByTime(1)
    expect(await readPublicContent()).toBeNull()
    expect(fetcher).toHaveBeenCalledTimes(3)
  })

  it('rechecks authority before the writer drain ends and rejects a delayed reply', async () => {
    vi.stubEnv('PUBLIC_CONTENT_CONFIRMED_VIEWS', '1')
    vi.stubEnv('PUBLIC_CONTENT_FULL_DRAIN_READS', '1')
    vi.stubEnv('PUBLIC_CONTENT_DIRECT_INDEX', '1')
    let release!: (reply: Response) => void
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(response(version))
      .mockResolvedValueOnce(response(JSON.stringify(snapshot)))
      .mockImplementationOnce(() => new Promise((resolve) => { release = resolve }))
    vi.stubGlobal('fetch', fetcher)
    expect(await readPublicContent()).toEqual(snapshot)
    vi.advanceTimersByTime(1_399)
    expect(await readPublicContent()).toEqual(snapshot)
    vi.advanceTimersByTime(1)
    const renewed = readPublicContent()
    expect(fetcher).toHaveBeenCalledTimes(3)
    vi.advanceTimersByTime(1_400)
    release(response(version))
    await expect(renewed).resolves.toBeNull()
  })

  it('renews on wall-clock rollback even inside the extended interval', async () => {
    vi.stubEnv('PUBLIC_CONTENT_CONFIRMED_VIEWS', '1')
    vi.stubEnv('PUBLIC_CONTENT_FULL_DRAIN_READS', '1')
    vi.stubEnv('PUBLIC_CONTENT_DIRECT_INDEX', '1')
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(response(version))
      .mockResolvedValueOnce(response(JSON.stringify(snapshot)))
      .mockResolvedValueOnce(response('fenced:next'))
    vi.stubGlobal('fetch', fetcher)
    expect(await readPublicContent()).toEqual(snapshot)
    vi.setSystemTime(Date.now() - 1)
    await expect(readPublicContent()).resolves.toBeNull()
    expect(fetcher).toHaveBeenCalledTimes(3)
  })

  it('never shares an ordinary pointer result with a caller that arrived after dispatch', async () => {
    let resolvePointer!: (reply: Response) => void
    const fetcher = vi.fn<typeof fetch>()
      .mockImplementationOnce(() => new Promise((resolve) => { resolvePointer = resolve }))
      .mockResolvedValueOnce(response('fenced:next'))
      .mockResolvedValueOnce(response(JSON.stringify(snapshot)))
    vi.stubGlobal('fetch', fetcher)
    const first = readPublicContent()
    const second = readPublicContent()
    resolvePointer(response('ready:legacy'))
    expect(await first).toEqual(snapshot)
    expect(await second).toBeNull()
  })

  it('can obtain a fresh pointer while an expired authority request is still in flight', async () => {
    let release!: (reply: Response) => void
    const fetcher = vi.fn<typeof fetch>()
      .mockImplementationOnce(() => new Promise((resolve) => { release = resolve }))
      .mockResolvedValueOnce(response('fenced:next'))
      .mockResolvedValueOnce(response(null))
      .mockResolvedValueOnce(response('fenced:next'))
    vi.stubGlobal('fetch', fetcher)
    const old = readPublicContent()
    vi.advanceTimersByTime(1_501)
    expect(await readPublicContent()).toBeNull()
    release(response(version))
    expect(await old).toBeNull()
    expect(await readPublicContent()).toBeNull()
    expect(fetcher).toHaveBeenCalledTimes(4)
  })

  it('falls back when a leased snapshot finishes loading after its authority expires', async () => {
    let release!: (response: Response) => void
    const payload = new Promise<Response>((resolve) => { release = resolve })
    vi.stubGlobal('fetch', vi.fn<typeof fetch>()
      .mockResolvedValueOnce(response(version))
      .mockImplementationOnce(() => payload))
    const read = readPublicContent()
    vi.advanceTimersByTime(750)
    release(response(JSON.stringify(snapshot)))
    await expect(read).resolves.toBeNull()
  })

  it('propagates a failed renewal without returning the old projection', async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(response(version))
      .mockResolvedValueOnce(response(JSON.stringify(snapshot)))
      .mockRejectedValueOnce(new Error('offline'))
    vi.stubGlobal('fetch', fetcher)
    expect(await readPublicContent()).toEqual(snapshot)
    vi.advanceTimersByTime(750)
    await expect(readPublicContent()).rejects.toThrow('Public content store request failed')
  })

  it('rejects a raw Redis URL as a substitute for the REST endpoint', async () => {
    vi.stubEnv('PUBLIC_CONTENT_KV_REST_API_URL', undefined)
    vi.stubEnv('PUBLIC_CONTENT_KV_REST_API_TOKEN', undefined)
    vi.stubEnv('PUBLIC_CONTENT_REDIS_TOKEN', 'fixture')
    await expect(readPublicContent()).rejects.toThrow('Invalid public content store endpoint')
  })

  it('batches only direct-link callers present before dispatch and observes later registration', async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(response([0, 1]))
      .mockResolvedValueOnce(response(1))
    vi.stubGlobal('fetch', fetcher)
    const first = mayHaveDirectLink('node', 'first')
    const duplicate = mayHaveDirectLink('node', 'first')
    const another = mayHaveDirectLink('share', 'another')
    expect(await Promise.all([first, duplicate, another])).toEqual([false, false, true])
    expect(await mayHaveDirectLink('node', 'first')).toBe(true)
    const commands = fetcher.mock.calls.map(([, options]) => JSON.parse(String(options?.body)))
    expect(commands.map(([verb]) => verb)).toEqual(['SMISMEMBER', 'SISMEMBER'])
    expect(commands[0]).toHaveLength(4)
  })

  it('preserves board ordering and merges exact increments without remembering count results', async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(response(['3', '5']))
      .mockResolvedValueOnce(response(7))
      .mockResolvedValueOnce(response('7'))
    vi.stubGlobal('fetch', fetcher)
    expect(await Promise.all([publicBoardViews(['a', 'b', 'a']), publicTreeViews('b')]))
      .toEqual([[3, 5, 3], 5])
    await Promise.all([recordPublicTreeView('b'), recordPublicTreeView('b')])
    expect(await publicTreeViews('b')).toBe(7)
    const commands = fetcher.mock.calls.map(([, options]) => JSON.parse(String(options?.body)))
    expect(commands.map(([verb]) => verb)).toEqual(['MGET', 'INCRBY', 'GET'])
    expect(commands[1][2]).toBe(2)
  })

  it('reports an ambiguous increment to each waiter without retrying it', async () => {
    const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new Error('acknowledgement lost'))
    vi.stubGlobal('fetch', fetcher)
    const results = await Promise.allSettled([recordPublicTreeView('a'), recordPublicTreeView('a')])
    expect(results.map(({ status }) => status)).toEqual(['rejected', 'rejected'])
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('uses signed negatives only for a snapshot checked inside its authority window', async () => {
    vi.stubEnv('PUBLIC_CONTENT_DIRECT_INDEX', '1')
    const digest = createHmac('sha256', 'fixture').update('node:known').digest('hex')
    const signature = createHmac('sha256', 'fixture').update('direct-index-v1\n' + version + '\n' + digest).digest('hex')
    const doc = { ...snapshot, directLinks: { signature, digests: [digest] } }
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(response(version))
      .mockResolvedValueOnce(response(JSON.stringify(doc)))
    vi.stubGlobal('fetch', fetcher)
    const read = (await readPublicContent())!
    expect(await mayHaveDirectLink('node', 'KNOWN', read)).toBe(true)
    expect(await mayHaveDirectLink('node', 'missing', read)).toBe(false)
    vi.stubEnv('PUBLIC_CONTENT_KV_REST_API_TOKEN', 'rotated')
    expect(await mayHaveDirectLink('node', 'missing', read)).toBe(true)
    vi.stubEnv('PUBLIC_CONTENT_KV_REST_API_TOKEN', 'fixture')
    vi.advanceTimersByTime(750)
    expect(await mayHaveDirectLink('node', 'missing', read)).toBe(true)
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('does not read pre-withdrawal projections or reuse a manifest attached to another version', async () => {
    vi.stubEnv('PUBLIC_CONTENT_DIRECT_INDEX', '1')
    const signature = createHmac('sha256', 'fixture').update('direct-index-v1\n' + version + '\n').digest('hex')
    vi.stubGlobal('fetch', vi.fn<typeof fetch>()
      .mockResolvedValueOnce(response(version))
      .mockResolvedValueOnce(response(JSON.stringify({ ...snapshot, format: 1 })))
      .mockResolvedValueOnce(response('ready:leased-v1:different'))
      .mockResolvedValueOnce(response(JSON.stringify({
        ...snapshot, directLinks: { signature, digests: [] },
      }))))
    expect(await readPublicContent()).toBeNull()
    const current = (await readPublicContent({ fresh: true }))!
    expect(await mayHaveDirectLink('node', 'missing', current)).toBe(true)
  })

  it('falls back on corrupted digests even while the snapshot authority is current', async () => {
    vi.stubEnv('PUBLIC_CONTENT_DIRECT_INDEX', '1')
    vi.stubGlobal('fetch', vi.fn<typeof fetch>()
      .mockResolvedValueOnce(response(version))
      .mockResolvedValueOnce(response(JSON.stringify({
        ...snapshot, directLinks: { signature: 'invalid', digests: [] },
      }))))
    expect(await mayHaveDirectLink('share', 'candidate', (await readPublicContent())!)).toBe(true)
  })

  it('acknowledges each confirmed view from the atomic result for its admitted cohort', async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(response(42))
      .mockRejectedValueOnce(new Error('lost acknowledgement'))
    vi.stubGlobal('fetch', fetcher)
    const first = confirmPublicTreeView('same')
    const second = confirmPublicTreeView('same')
    await expect(Promise.all([first, second])).resolves.toEqual([41, 42])
    await expect(confirmPublicTreeView('same')).rejects.toThrow('Public content store request failed')
    const commands = fetcher.mock.calls.map(([, options]) => JSON.parse(String(options?.body)))
    expect(commands.map(([verb]) => verb)).toEqual(['INCRBY', 'INCR'])
    expect(commands[0][2]).toBe(2)
  })

  it('dispatches a pair early, keeps different keys separate, and clears the deadline', async () => {
    vi.stubEnv('PUBLIC_CONTENT_CONFIRMED_VIEW_PAIRS', '1')
    vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout'] })
    let acknowledge!: (reply: Response) => void
    const fetcher = vi.fn<typeof fetch>()
      .mockImplementationOnce(() => new Promise((resolve) => { acknowledge = resolve }))
      .mockResolvedValueOnce(response(1))
    vi.stubGlobal('fetch', fetcher)
    const first = confirmPublicTreeView('paired')
    const different = confirmPublicTreeView('different')
    expect(fetcher).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    const second = confirmPublicTreeView('paired')
    expect(fetcher).toHaveBeenCalledTimes(1)
    const pairResults = Promise.all([first, second])
    acknowledge(response(12))
    await expect(pairResults).resolves.toEqual([11, 12])
    await vi.advanceTimersByTimeAsync(10)
    await expect(different).resolves.toBe(1)
    const commands = fetcher.mock.calls.map(([, options]) => JSON.parse(String(options?.body)))
    expect(commands.map(([verb, key, delta]) => [verb, key.split(':').at(-1), delta])).toEqual([
      ['INCRBY', 'paired', 2], ['INCR', 'different', undefined],
    ])
  })

  it('refreshes board counts with the authority only when the publication still matches', async () => {
    vi.stubEnv('PUBLIC_CONTENT_CONFIRMED_VIEWS', '1')
    const doc = { ...snapshot, daily: [{ id: 'a' }, { id: 'b' }] }
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(response(version))
      .mockResolvedValueOnce(response(JSON.stringify(doc)))
      .mockResolvedValueOnce(response(['1', '2']))
      .mockResolvedValueOnce(response([version, '3', '4']))
      .mockResolvedValueOnce(response(['ready:leased-v1:new', '5', '6']))
      .mockResolvedValueOnce(response(JSON.stringify(doc)))
      .mockResolvedValueOnce(response(['7', '8']))
    vi.stubGlobal('fetch', fetcher)
    const first = (await readPublicContent())!
    await expect(publicBoardViews(['b', 'a'], first)).resolves.toEqual([2, 1])
    vi.advanceTimersByTime(751)
    expect(await readPublicContent()).toBe(first)
    await expect(publicBoardViews(['a', 'b'], first)).resolves.toEqual([3, 4])
    vi.advanceTimersByTime(751)
    const next = (await readPublicContent())!
    expect(next).not.toBe(first)
    await expect(publicBoardViews(['a', 'b'], next)).resolves.toEqual([7, 8])
  })

  it('samples only the experimental counts and renews after the bounded interval', async () => {
    vi.stubEnv('PUBLIC_CONTENT_EXPERIMENTAL_VIEWS', '1')
    const doc = { ...snapshot, daily: [{ id: 'a' }, { id: 'b' }] } as PublicContent
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(response(['1', '2']))
      .mockResolvedValueOnce(response(['3', '4']))
    vi.stubGlobal('fetch', fetcher)
    expect(await publicTreeViews('a', doc)).toBe(1)
    vi.advanceTimersByTime(749)
    expect(await publicBoardViews(['b', 'a'], doc)).toEqual([2, 1])
    vi.advanceTimersByTime(1)
    expect(await publicTreeViews('b', doc)).toBe(4)
    expect(fetcher).toHaveBeenCalledTimes(2)
  })
})
