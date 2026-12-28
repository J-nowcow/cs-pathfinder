// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { GrowthBanner } from '@/components/home/GrowthHome'
import { HomeStudio } from '@/components/home/HomeStudio'
import { SavedStarsProvider } from '@/components/home/SavedExperiments'
import { homeQuestions, storageKey } from '../../orbit-search/src/model.js'

function visit() {
  return render(<SavedStarsProvider><HomeStudio showHero showRecords /></SavedStarsProvider>)
}

afterEach(() => {
  cleanup()
  localStorage.clear()
  history.replaceState(null, '', '/')
})

describe('desktop curiosity home', () => {
  it('starts with choices, opens only the chosen activity and returns focus to its choice', () => {
    visit()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('궁금해서 물어본 것들이, 어느새 내 실력이 되는 곳')
    expect(screen.getByText(/별에 담은 질문은 다시 열어 이어서 배울 수 있어요/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: '페이지 열기' })).toBeNull()
    expect(screen.queryByRole('link', { name: /최근 별 복습하기/ })).toBeNull()
    const question = /같은 페이지를 다시 열 때도 서버에 물어볼까/
    const choice = screen.getByRole('link', { name: question })
    fireEvent.click(choice)
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: question }))
    expect(screen.queryByRole('button', { name: '안내 문서 바꾸기' })).toBeNull()
    expect(screen.queryByRole('button', { name: '내 별자리에 저장' })).toBeNull()
    fireEvent.click(screen.getByRole('link', { name: '다른 질문 고르기' }))
    expect(document.activeElement).toBe(choice)
    expect(location.hash).toBe('#questions')
  })

  it('names the next use and the review separately for saved stack progress', () => {
    const { rerender } = render(<GrowthBanner resume={{ lesson: 'stack', level: 2 }}>{null}</GrowthBanner>)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('지난번에 배운 스택으로 지운 그림을 되살려 볼까요?')
    rerender(<GrowthBanner resume={{ lesson: 'stack', level: 3 }}>{null}</GrowthBanner>)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('지운 그림을 되살리는 순서를 떠올려 볼까요?')
  })

  it('compares the cache routes, restores the experiment on reload and offers review after explicit save', () => {
    const first = visit()
    fireEvent.click(screen.getByRole('link', { name: /같은 페이지를 다시 열 때도/ }))
    fireEvent.click(screen.getByRole('button', { name: '페이지 열기' }))
    expect(screen.getByText(/서버에서 응답을 받아 기기에 보관했어요/).getAttribute('role')).toBe('status')
    expect(localStorage.getItem(storageKey)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '내 별자리에 저장' }))
    expect(screen.getByRole('link', { name: '이 조건으로 복습하기' }).getAttribute('href'))
      .toBe('/orbit/private#learn/cache/home-page-request/saved/review')
    expect(JSON.parse(localStorage.getItem(storageKey)!)[0].state.result).toBe('server')
    first.unmount()
    const second = visit()
    fireEvent.click(screen.getByRole('button', { name: '같은 페이지 다시 열기' }))
    expect(screen.getByText(/이렇게 다음에 쓸 응답을 보관하는 곳이 캐시예요/)).toBeTruthy()
    expect(JSON.parse(localStorage.getItem(storageKey)!)[0].state.result).toBe('server')
    fireEvent.click(screen.getByRole('button', { name: '내 별자리에 저장' }))
    expect(JSON.parse(localStorage.getItem(storageKey)!)).toEqual([{
      topic: 'cache', question: homeQuestions.cache.id, state: {
        origin: 'before', stored: 'before', fresh: true, requests: 1, result: 'cache',
      },
    }])
    second.unmount()
    history.replaceState(null, '', '/')
    visit()
    expect(screen.getByRole('link', { name: '최근 별 복습하기 · 페이지 다시 열기' }).getAttribute('href'))
      .toBe('/orbit/private#learn/cache/home-page-request/saved/review')
  })

  it('updates the example answer only after updating the search copy and preserves each topic’s state', () => {
    visit()
    const action = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
    const back = () => fireEvent.click(screen.getByRole('link', { name: '다른 질문 고르기' }))
    const openRag = () => fireEvent.click(screen.getByRole('link', { name: /AI는 어떤 문서를/ }))
    openRag()
    action('안내 문서 바꾸기')
    expect(screen.getByText(/답변은 아직 예전 사본을 참고해요/)).toBeTruthy()
    expect(screen.getByRole('link', { name: /전체 실험과 원리 읽기/ }).getAttribute('href'))
      .toBe('/orbit/learn/rag/update#home-rag=1.0')
    back()
    fireEvent.click(screen.getByRole('link', { name: /여럿이 한 프로젝트에서/ }))
    action('내 작업에 커밋 추가')
    expect(screen.getByText('main은 C1, feature는 C2예요.')).toBeTruthy()
    action('내 별자리에 저장')
    expect(screen.getByRole('link', { name: '이 조건으로 복습하기' }).getAttribute('href'))
      .toBe('/orbit/private#learn/git/home-branches/saved/review')
    back()
    openRag()
    action('바뀐 문서를 검색에 반영')
    expect(screen.getByRole('link', { name: /전체 실험과 원리 읽기/ }).getAttribute('href'))
      .toBe('/orbit/learn/rag/update#home-rag=1.1')
    action('내 별자리에 저장')
    expect(screen.getByRole('link', { name: '이 조건으로 복습하기' }).getAttribute('href'))
      .toBe('/orbit/private#learn/rag/home-documents/saved/review')
  })

  it('honors the previous expiry and prediction bookmarks', () => {
    history.replaceState(null, '', '/#diagnose')
    visit()
    expect(document.activeElement?.id).toBe('diagnose')
    fireEvent.click(screen.getByRole('button', { name: '요청 보내기' }))
    fireEvent.click(screen.getByRole('button', { name: '50 MB로 바꾸기' }))
    expect(screen.getByRole('radio', { name: '보관했던 10 MB' })).toBeTruthy()
  })
})
