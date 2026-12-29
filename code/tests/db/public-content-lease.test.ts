import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  mayHaveDirectLink, publicBoardViews, publicContentEnabled, publicTreeViews, readPublicContent, recordPublicTreeView,
} from '@/lib/public-content/store'

const snapshot = { format: 1, builtFor: '2026-12-29' }
const version = 'ready:leased-v1:edition'
const response = (result: unknown) => Response.json({ result })

let namespace = 0

beforeEach(() => {
  vi.stubEnv('PUBLIC_CONTENT_KV_REST_API_URL', 'http://127.0.0.1:12345')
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
    expect(fetcher.mock.calls[0][0]).toEqual(new URL('http://127.0.0.1:12345'))
    vi.advanceTimersByTime(749)
    expect(await readPublicContent()).toEqual(snapshot)
    vi.advanceTimersByTime(1)
    expect(await readPublicContent()).toBeNull()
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

  it('propagates a failed renewal without returning the old projection', async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(response(version))
      .mockResolvedValueOnce(response(JSON.stringify(snapshot)))
      .mockRejectedValueOnce(new Error('offline'))
    vi.stubGlobal('fetch', fetcher)
    expect(await readPublicContent()).toEqual(snapshot)
    vi.advanceTimersByTime(750)
    await expect(readPublicContent()).rejects.toThrow('offline')
  })

  it('rejects a raw Redis URL as a substitute for the REST endpoint', () => {
    vi.stubEnv('PUBLIC_CONTENT_KV_REST_API_URL', undefined)
    vi.stubEnv('PUBLIC_CONTENT_KV_REST_API_TOKEN', undefined)
    expect(() => publicContentEnabled()).toThrow('Incomplete public content store configuration')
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
})
