import { describe, expect, it } from 'vitest'
import { changeState, gitPointers, homeQuestions, initialState, readSavedStars, saveStar, searchProject, storageKey } from '../../orbit-search/src/model.js'
import { reviewChallenge } from '../../orbit-search/src/review.js'

describe('Review a saved StarSkein experiment', () => {
  it('uses the saved cache condition and compares the same request with and without expiration', () => {
    const cached = changeState('cache', initialState('cache'), 'request')
    const saved = Object.freeze(changeState('cache', cached, 'edit'))
    const review = reviewChallenge('cache', saved)
    expect(review.run(false).answer).toBe('10 MB')
    expect(review.run(true).answer).toBe('50 MB')
    expect(saved).toEqual({ origin: 'after', stored: 'before', fresh: true, requests: 1, result: 'server' })
    expect(reviewChallenge('cache', changeState('cache', saved, 'expire')).run().answer).toBe('50 MB')
  })

  it.each(['server', 'cache'] as const)('replays the saved page request from the %s response', result => {
    const first = changeState('cache', initialState('cache'), 'request')
    const state = Object.freeze(result === 'server' ? first : changeState('cache', first, 'request'))
    const replay = reviewChallenge('cache', state, homeQuestions.cache.id)
    expect(replay.context).toContain(result === 'server' ? '처음 열었을 때' : '두 번째에는')
    expect(replay.scenario).toContain(result === 'server' ? '두 번째로 열면' : '세 번째로 열면')
    expect(replay.run().answer).toBe('기기에 보관한 응답')
    expect(replay.run().reason).toContain('1회 → 1회')
    expect(replay.run(true).answer).toBe('서버에서 받은 응답')
    expect(replay.run(true).reason).toContain('1회 → 2회')
    expect(state).toMatchObject({ requests: 1, fresh: true, result })
  })

  it('preserves earlier cache IDs and exact values when adding a home page star', () => {
    const first = changeState('cache', initialState('cache'), 'request')
    const second = changeState('cache', first, 'request')
    const previous = [
      { topic: 'cache', question: 'intro', state: second },
      { topic: 'cache', question: 'expiry', state: changeState('cache', second, 'edit') },
    ]
    const values = new Map([[storageKey, JSON.stringify(previous)]])
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value) },
    }
    expect(readSavedStars(() => storage).entries).toEqual(previous)
    expect(saveStar(storage, 'cache', homeQuestions.cache.id, second)).toBe(true)
    expect(readSavedStars(() => storage).entries).toEqual([
      ...previous, { topic: 'cache', question: homeQuestions.cache.id, state: second },
    ])
    expect(reviewChallenge('cache', second, 'intro').context).toContain('서버 한도')
  })

  it('asks where an equal cached value came from', () => {
    const saved = changeState('cache', initialState('cache'), 'request')
    const review = reviewChallenge('cache', saved)
    expect(review.choices).toEqual(['기기에 보관한 응답', '서버에서 받은 응답'])
    expect(review.run().answer).toBe('기기에 보관한 응답')
    expect(review.run(true).answer).toBe('서버에서 받은 응답')
  })

  it.each(['before', 'after'] as const)('reads indexed %s when the README changes', indexed => {
    const saved = Object.freeze({ document: indexed, indexed })
    const review = reviewChallenge('rag', saved)
    expect(review.run().answer).toBe(searchProject(indexed).command)
    expect(review.run(true).answer).toBe(searchProject(indexed === 'before' ? 'after' : 'before').command)
    expect(saved).toEqual({ document: indexed, indexed })
  })

  it('keeps a newer saved README in place when the index is already stale', () => {
    const saved = Object.freeze({ document: 'after', indexed: 'before' } as const)
    const review = reviewChallenge('rag', saved)
    expect(review.run().answer).toBe(searchProject('before').command)
    expect(review.run(true).answer).toBe(searchProject('after').command)
    expect(saved).toEqual({ document: 'after', indexed: 'before' })
  })

  it.each([0, 2, 12])('predicts one commit from a saved feature with %s commits', commits => {
    const saved = Object.freeze({ commits })
    const review = reviewChallenge('git', saved)!
    const moved = gitPointers(changeState('git', saved, 'commit'))
    expect(moved).toEqual({ main: 'C1', feature: 'C' + (commits + 2) })
    expect(review.run().answer).toBe('main은 ' + moved.main + ', feature는 ' + moved.feature)
    expect(review.choices).toContain(review.run().answer)
    expect(saved).toEqual({ commits })
  })
  it('refuses an additional commit when the saved counter is at the safe limit', () => {
    expect(reviewChallenge('git', { commits: Number.MAX_SAFE_INTEGER })).toBeNull()
  })
})
