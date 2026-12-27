import { describe, expect, it, vi } from 'vitest'
import { changeState, initialState, InvalidStarsError, readSavedStars, removeTopicStars, saveStar, storageKey } from '../../orbit-search/src/model.js'

describe('StarSkein experiment stars', () => {
  it('opens the legacy state and keeps one entry per question across home saves', () => {
    const old = { topic: 'git', question: 'main', state: { commits: 2 } }
    let raw = JSON.stringify([old])
    const storage = {
      getItem: vi.fn(() => raw),
      setItem: vi.fn((_key: string, value: string) => { raw = value }),
    }
    const first = changeState('cache', initialState('cache'), 'request')
    const edited = changeState('cache', first, 'edit')
    const stale = changeState('cache', edited, 'request')
    expect(stale).toMatchObject({ origin: 'after', stored: 'before', requests: 1, result: 'cache' })
    const expired = changeState('cache', stale, 'expire')
    const updated = changeState('cache', expired, 'request')
    expect(updated).toMatchObject({ origin: 'after', stored: 'after', requests: 2, result: 'server' })

    expect(saveStar(storage, 'cache', 'expiry', stale)).toBe(true)
    expect(saveStar(storage, 'cache', 'expiry', updated)).toBe(true)
    expect(saveStar(storage, 'cache', 'expiry', updated)).toBe(false)
    expect(storage.getItem).toHaveBeenCalledWith(storageKey)
    expect(storage.setItem).toHaveBeenCalledTimes(2)
    expect(readSavedStars(() => storage)).toEqual({
      available: true,
      entries: [old, { topic: 'cache', question: 'expiry', state: updated }],
    })
  })

  it('preserves a damaged list when a valid older star can still be read', () => {
    const git = { topic: 'git', question: 'main', state: { commits: 2 } }
    const raw = JSON.stringify([git, { topic: 'rag', question: 'intro', state: null }])
    const storage = { getItem: () => raw, setItem: vi.fn() }
    expect(readSavedStars(() => storage)).toEqual({ entries: [git], available: true, partial: true })
    expect(() => saveStar(storage, 'cache', 'expiry', initialState('cache'))).toThrow(InvalidStarsError)
    expect(() => removeTopicStars(storage, 'git')).toThrow(InvalidStarsError)
    expect(storage.setItem).not.toHaveBeenCalled()
    expect(readSavedStars(() => ({ getItem: () => '[{}]' }))).toEqual({ entries: [], available: false })
  })

  it('preserves unreadable legacy storage and leaves the experiment usable', () => {
    const storage = { getItem: () => '{invalid', setItem: vi.fn() }
    expect(readSavedStars(() => storage)).toEqual({ entries: [], available: false })
    const state = changeState('cache', initialState('cache'), 'request')
    expect(() => saveStar(storage, 'cache', 'expiry', state)).toThrow(InvalidStarsError)
    expect(storage.setItem).not.toHaveBeenCalled()
  })
})
