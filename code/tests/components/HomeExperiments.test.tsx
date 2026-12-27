// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { CacheWorkbench } from '@/components/home/CacheWorkbench'
import { HomeStarReview, SavedStarsProvider } from '@/components/home/SavedExperiments'
import { storageKey } from '../../orbit-search/src/model.js'

afterEach(() => {
  cleanup()
  localStorage.clear()
  history.replaceState(null, '')
})

describe('home experiments', () => {
  it('keeps a single response next to the request and applies edits and expiry without moving focus', () => {
    const { container } = render(<CacheWorkbench />)
    const request = screen.getByRole('button', { name: '요청 보내기' })
    const region = container.querySelector<HTMLElement>('.sk-output[role=status]')!
    const response = within(region)
    const edit = screen.getByRole('button', { name: '50 MB로 바꾸기' })
    expect(request.compareDocumentPosition(region) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(edit.getAttribute('aria-disabled')).toBe('true')
    request.focus()
    fireEvent.click(request)
    expect(document.activeElement).toBe(request)
    expect(response.getByText('10 MB')).toBeTruthy()
    expect(response.getByText('서버 요청 1회')).toBeTruthy()
    edit.focus()
    fireEvent.click(edit)
    expect(document.activeElement).toBe(edit)
    expect(response.getByText('서버 한도를 50 MB로 올렸어요.')).toBeTruthy()
    fireEvent.click(request)
    expect(response.getByText('기기에 보관한 응답을 썼어요.')).toBeTruthy()
    expect(response.getByText('10 MB')).toBeTruthy()
    expect(response.getByText('서버 요청 1회')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '보관 기한 끝내기' }))
    fireEvent.click(request)
    expect(response.getByText('50 MB')).toBeTruthy()
    expect(response.getByText('서버 요청 2회')).toBeTruthy()
    expect(localStorage.getItem(storageKey)).toBeNull()
  })

  it('offers the latest replayable star and reacts to removal in another tab', () => {
    localStorage.setItem(storageKey, JSON.stringify([
      { topic: 'git', question: 'main', state: { commits: 3 } },
      { topic: 'git', question: 'intro', state: { commits: Number.MAX_SAFE_INTEGER } },
      { topic: 'rag', question: 'not-a-question', state: { document: 'after', indexed: 'before' } },
    ]))
    render(<SavedStarsProvider><HomeStarReview /></SavedStarsProvider>)
    expect(screen.getByRole('link', { name: /feature에서 커밋하면 main도 움직여/ }).getAttribute('href'))
      .toBe('/orbit/private#learn/git/main/saved/review')
    localStorage.removeItem(storageKey)
    fireEvent(window, new StorageEvent('storage', { key: storageKey }))
    expect(screen.queryByRole('link', { name: /복습하기/ })).toBeNull()
  })
})
