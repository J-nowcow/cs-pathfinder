// @vitest-environment happy-dom
import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LibraryProgress } from '@/components/library/LibraryProgress'
import { ANSWER_PRACTICE_STORAGE_KEY, emptyAnswerPractice, markAnswerReview, serializeAnswerPractice, updateAnswerDraft } from '@/lib/answer-practice/storage'
import { emptyLibrary, updateStudy, LIBRARY_KEY } from '@/lib/library/storage'
beforeEach(() => localStorage.clear())
afterEach(() => { cleanup(); vi.useRealTimers() })
const exam = 'impe-140-1-06'
function seed() {
  const older = new Date(Date.now() - 3 * 86400000).toISOString()
  const latest = new Date(Date.now() - 3600000).toISOString()
  let state = updateStudy(
    emptyLibrary(),
    'topic:normalization',
    {
      title: '정규화와 역정규화',
      href: '/learn/engineer/normalization',
      track: 'engineer',
    },
    { status: 'review' },
    older,
  )!
  state = updateStudy(
    state,
    'exam:' + exam,
    {
      title: '140회 1교시 6번',
      href: '/learn/engineer?exam=' + exam + '#' + exam,
      track: 'engineer',
    },
    { draft: '검색 결과를 결합할 때 두 점수의 기준을 확인한다.' },
    latest,
  )!
  localStorage.setItem(LIBRARY_KEY, JSON.stringify(state))
  return JSON.stringify(state)
}
describe('통계보다 공부할 내용을 앞세우는 서재', () => {
  it('가장 최근 항목을 크게 표시하고 정확한 이어보기 주소·내 초안을 유지한다', async () => {
    const before = seed()
    render(<LibraryProgress questionTitles={{ [exam]: '하이브리드 검색' }} />)
    const focus = within(
      screen.getByRole('region', { name: '이어서 공부할 내용' }),
    )
    expect(focus.getByRole('heading', { name: '하이브리드 검색' })).toBeTruthy()
    expect(
      focus.getByRole('link', { name: '이어서 읽기' }).getAttribute('href'),
    ).toBe('/learn/engineer?exam=' + exam + '#' + exam)
    expect(focus.getByText(/두 점수의 기준/)).toBeTruthy()
    const review = within(screen.getByRole('region', { name: '지금 할 수 있는 복습' }))
    expect(review.getByRole('link', { name: /정규화와 역정규화/ })).toBeTruthy()
    const disclosure = screen.getByText('분야별 학습 기록').closest('details')!
    expect(disclosure.open).toBe(false)
    await userEvent.setup().click(screen.getByText('분야별 학습 기록'))
    expect(disclosure.open).toBe(true)
    expect(localStorage.getItem(LIBRARY_KEY)).toBe(before)
  })
  it('keeps personal resume/review in the shelf and points catalogue discovery to the resources page', () => {
    seed()
    render(
      <LibraryProgress
        mode="shelf"
        questionTitles={{ [exam]: '하이브리드 검색' }}
      />,
    )
    expect(screen.getByRole('link', { name: '이어서 읽기' })).toBeTruthy()
    expect(screen.queryByRole('region', { name: '공부 자료' })).toBeNull()
    expect(screen.getByRole('link', { name: '다른 공부 자료 찾기 →' }).getAttribute('href')).toBe('/learn/resources')
    expect(
      screen
        .getByRole('link', { name: /복습할 내용 1개/ })
        .getAttribute('href'),
    ).toBe('/learn/progress#desk-review-heading')
    expect(screen.queryByText('분야별 학습 기록')).toBeNull()
  })
  it('기록이 없으면 실제 공부 자료를 제시하고 가짜 진도나 최근 기록을 만들지 않는다', () => {
    render(<LibraryProgress />)
    expect(screen.getByRole('region', { name: '공부 시작하기' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: '이어서 읽기' })).toBeNull()
    expect(
      screen
        .getByRole('link', { name: /정보관리기술사 정규화와 역정규화/ })
        .getAttribute('href'),
    ).toBe('/learn/engineer/normalization')
    expect(
      screen.queryByRole('heading', { name: '이전에 공부한 내용' }),
    ).toBeNull()
    expect(localStorage.getItem(LIBRARY_KEY)).toBeNull()
  })
  it('shows a real CS review date before midnight in Korea and a working due link after midnight', () => {
    vi.setSystemTime(new Date('2026-12-28T14:59:59Z'))
    const draft = updateAnswerDraft(emptyAnswerPractice(), 'q1', '합성 답변', '2026-12-28T10:59:00Z')
    const answer = serializeAnswerPractice(markAnswerReview(draft, 'q1', 'needs-review', '2026-12-28T11:00:00Z'))
    localStorage.setItem(ANSWER_PRACTICE_STORAGE_KEY, answer)
    render(<LibraryProgress />)
    const review = within(screen.getByRole('region', { name: '지금 할 수 있는 복습' }))
    expect(review.getByText('오늘 0개')).toBeTruthy()
    expect(review.getByText('2026-12-29').getAttribute('datetime')).toBe('2026-12-29')
    expect(review.getByRole('link', { name: /CS 답변 기록/ }).getAttribute('href')).toBe('/me#answer-records')
    cleanup()
    vi.setSystemTime(new Date('2026-12-28T15:00:00Z'))
    render(<LibraryProgress />)
    expect(screen.getByRole('link', { name: /CS 답안 복습/ }).getAttribute('href')).toBe('/q/q1')
    expect(localStorage.getItem(ANSWER_PRACTICE_STORAGE_KEY)).toBe(answer)
  })
  it('distinguishes no dates from unreadable records', async () => {
    render(<LibraryProgress />)
    expect(screen.getByText('정해진 복습 일정이 없어요.')).toBeTruthy()
    cleanup()
    localStorage.setItem(ANSWER_PRACTICE_STORAGE_KEY, '{broken')
    render(<LibraryProgress />)
    expect(screen.getByText('복습 일정을 모두 확인하지 못했어요.')).toBeTruthy()
    expect(screen.queryByText('정해진 복습 일정이 없어요.')).toBeNull()
    localStorage.removeItem(ANSWER_PRACTICE_STORAGE_KEY)
    await userEvent.click(screen.getByRole('button', { name: '복습 기록 다시 읽기' }))
    expect(screen.getByText('정해진 복습 일정이 없어요.')).toBeTruthy()
  })
})
