import { describe, expect, it } from 'vitest'
import { cacheExplanationHref, cacheFromHomeFragment, changeState, initialState } from '../../orbit-search/src/model.js'
import { legacyPmpTarget } from '@/lib/pmp/routes'

describe('learning journey handoffs', () => {
  it('retains the cache and origin as different values with the server request count', () => {
    const requested = changeState('cache', initialState('cache'), 'request')
    const edited = changeState('cache', requested, 'edit')
    const replayed = changeState('cache', edited, 'request')
    const href = cacheExplanationHref(replayed)
    expect(cacheFromHomeFragment(new URL(href, 'https://example.com').hash)).toEqual({
      origin: 'after', stored: 'before', fresh: true, requests: 1, result: 'cache',
    })
    expect(cacheExplanationHref(initialState('cache'))).toBe('/orbit/learn/cache/expiry')
  })

  it.each(['', '#home-cache=1.0.1.0.1', '#home-cache=1.0.1.9007199254740992.1', '#home-cache=2.0.1.1.1'])(
    'discards an invalid home handoff %s',
    hash => expect(cacheFromHomeFragment(hash)).toBeNull(),
  )

  it('follows only explicitly supported PMP fragments', () => {
    const routes = { 'lesson/n35': '/learn/pmp/n35', 'lesson/n41/case': '/learn/pmp/n41#lesson-case' }
    expect(legacyPmpTarget('#lesson/n35', routes)).toBe('/learn/pmp/n35')
    expect(legacyPmpTarget('#lesson/n41%2Fcase', routes)).toBe('/learn/pmp/n41#lesson-case')
    for (const hash of ['#finance', '#lesson/n00', '#lesson/n35/more', '#lesson/%', '#lesson//elsewhere', '#constructor']) {
      expect(legacyPmpTarget(hash, routes)).toBeUndefined()
    }
  })
})
