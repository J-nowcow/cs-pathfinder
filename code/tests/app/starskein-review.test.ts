import { describe, expect, it } from 'vitest'
import { changeState, gitPointers, initialState, searchProject } from '../../orbit-search/src/model.js'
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
