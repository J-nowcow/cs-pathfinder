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
    expect(response.getByText('앱에 표시된 한도').nextElementSibling?.textContent).toBe('10 MB')
    expect(response.getByText('서버 요청 1회')).toBeTruthy()
    edit.focus()
    fireEvent.click(edit)
    expect(document.activeElement).toBe(edit)
    expect(response.getByText('아직 다시 요청하지 않았어요.')).toBeTruthy()
    expect(response.getByText('50 MB').previousElementSibling?.textContent).toBe('서버가 정한 한도')
    expect(response.getByText('10 MB').previousElementSibling?.textContent).toBe('앱에 표시된 한도')
    fireEvent.click(request)
    expect(response.getByText('기기에 보관한 응답을 썼어요.')).toBeTruthy()
    expect(response.getByText('앱에 표시된 한도').nextElementSibling?.textContent).toBe('10 MB')
    expect(response.getByText('서버 요청 1회')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '보관 기한 끝내기' }))
    fireEvent.click(request)
    expect(response.getByText('앱에 표시된 한도').nextElementSibling?.textContent).toBe('50 MB')
    expect(response.getByText('서버 요청 2회')).toBeTruthy()
    expect(localStorage.getItem(storageKey)).toBeNull()
  })

  it('offers review beside the first save and shows the home shortcut on a new visit', () => {
    const visit = render(<SavedStarsProvider><HomeStarReview /><CacheWorkbench /></SavedStarsProvider>)
    fireEvent.click(screen.getByRole('button', { name: '요청 보내기' }))
    fireEvent.click(screen.getByRole('button', { name: '내 별에 담기' }))
    expect(screen.getByRole('link', { name: /이 조건으로 복습하기/ })).toBeTruthy()
    expect(screen.queryByRole('link', { name: /최근에 담은 별/ })).toBeNull()
    visit.unmount()
    render(<SavedStarsProvider><HomeStarReview /></SavedStarsProvider>)
    expect(screen.getByRole('link', { name: /최근에 담은 별/ })).toBeTruthy()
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
