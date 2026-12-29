// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MePanel } from '@/components/MePanel'
import {
  ANSWER_PRACTICE_STORAGE_KEY,
  serializeAnswerPractice,
  updateAnswerDraft,
  emptyAnswerPractice,
  markAnswerReview,
} from '@/lib/answer-practice/storage'

beforeEach(() => window.localStorage.clear())
afterEach(cleanup)

describe('학습 기록의 답변 초안', () => {
  it('preserves browser records when the question list is unavailable', async () => {
    const draft = updateAnswerDraft(emptyAnswerPractice(), 'q1', 'fixture', '2026-08-13')
    const stored = serializeAnswerPractice(draft)
    localStorage.setItem(ANSWER_PRACTICE_STORAGE_KEY, stored)

    render(<MePanel />)

    expect(await screen.findByText('답변 기록')).toBeTruthy()
    expect(screen.getByText(/복습 일정을 표시할 수 없어요/)).toBeTruthy()
    expect(screen.queryByText(/저장한 CS 답안이나 복습 일정이 없어요/)).toBeNull()
    expect(screen.queryByText(/있는 질문을 모두 읽으셨습니다/)).toBeNull()
    expect(screen.getByText('1개')).toBeTruthy()
    expect(localStorage.getItem(ANSWER_PRACTICE_STORAGE_KEY)).toBe(stored)
  })

  it('저장한 초안을 질문 링크로 다시 이어준다', async () => {
    const draft = updateAnswerDraft(emptyAnswerPractice(), 'q1', '내 답', '2026-08-13')
    localStorage.setItem(ANSWER_PRACTICE_STORAGE_KEY, serializeAnswerPractice(markAnswerReview(draft, 'q1', 'needs-review', '2026-08-13')))
    render(
      <MePanel
        all={[{ id: 'q1', number: 7, question: '멱등성이 필요한 이유는?', category: '분산시스템' }]}
        track={{ title: '백엔드 CS 면접 30', total: 2, questionIds: ['q1', 'q2'] }}
      />,
    )

    await waitFor(() => expect(screen.getByText('답변 기록')).toBeTruthy())
    const archive = screen.getByText('답변 기록').closest('section')!
    const link = archive.querySelector('a')
    expect(link?.getAttribute('href')).toBe('/q/7')
    expect(archive.querySelector('span')?.textContent).toContain('다시 볼 답')
    expect(archive.id).toBe('answer-records')
    expect(archive.querySelector('time')?.dateTime).toBe('2026-08-14')
    expect(screen.getByText('다시 볼 답 1개')).toBeTruthy()
    expect(screen.getByText('오늘 복습')).toBeTruthy()
    expect(screen.getByText('1/2문제 자기 점검')).toBeTruthy()
    expect(screen.getByText('1개')).toBeTruthy()
    expect(screen.getByText(/답변 초안은 로그인해도/)).toBeTruthy()
  })

  it('밀린 복습은 다섯 문제 뒤부터 접어 두되 모두 이어 갈 수 있다', async () => {
    let practice = emptyAnswerPractice()
    const all = Array.from({ length: 7 }, (_, index) => ({
      id: `q${index}`,
      number: index + 1,
      question: `복습 질문 ${index + 1}`,
      category: '운영체제',
    }))
    for (const candidate of all) {
      practice = updateAnswerDraft(practice, candidate.id, '내 답', '2026-08-01')
      practice = markAnswerReview(practice, candidate.id, 'needs-review', '2026-08-01T00:00:00Z')
    }
    localStorage.setItem(ANSWER_PRACTICE_STORAGE_KEY, serializeAnswerPractice(practice))

    render(<MePanel all={all} />)

    await waitFor(() => expect(screen.getByText('오늘 복습')).toBeTruthy())
    const due = screen.getByRole('heading', { name: '오늘 복습' }).closest('section')!
    expect(within(due).getByText('복습 2문제 더 보기')).toBeTruthy()
    expect(within(due).getByText('복습 질문 7').closest('a')?.getAttribute('href')).toBe('/q/7')
    const archive = screen.getByRole('region', { name: '답변 기록' })
    const more = within(archive).getByText('다른 답변 기록 2개 더 보기').closest('details')
    expect(more?.querySelector('a[href="/q/7"]')).toBeTruthy()
  })
  it('includes a scheduled question without presenting it as a written draft', async () => {
    const draft = updateAnswerDraft(emptyAnswerPractice(), 'q1', '합성 답변', '2026-12-28T10:59:00Z')
    const reviewed = markAnswerReview(draft, 'q1', 'needs-review', '2026-12-28T11:00:00Z')
    localStorage.setItem(ANSWER_PRACTICE_STORAGE_KEY, serializeAnswerPractice(updateAnswerDraft(reviewed, 'q1', '', '2026-12-28T11:01:00Z')))
    render(<MePanel all={[{ id: 'q1', number: 7, question: '멱등성이 필요한 이유는?', category: '분산시스템' }]} />)
    await waitFor(() => expect(screen.getByText('답변 기록')).toBeTruthy())
    const records = document.getElementById('answer-records')!
    expect(records.querySelector('a')?.getAttribute('href')).toBe('/q/7')
    expect(records.querySelector('time')?.dateTime).toBe('2026-12-29')
  })
})

it('refreshes the open answer records when another tab updates a review', async () => {
  const draft = updateAnswerDraft(emptyAnswerPractice(), 'q1', '내 답', '2026-08-13')
  const before = markAnswerReview(draft, 'q1', 'needs-review', '2026-08-13')
  localStorage.setItem(ANSWER_PRACTICE_STORAGE_KEY, serializeAnswerPractice(before))
  render(<MePanel all={[{ id: 'q1', number: 7, question: '멱등성이 필요한 이유는?', category: '분산시스템' }]} />)
  const records = await screen.findByRole('region', { name: '답변 기록' })
  expect(within(records).getByText('다시 볼 답 1개')).toBeTruthy()
  const after = markAnswerReview(before, 'q1', 'understood', '2026-08-14')
  localStorage.setItem(ANSWER_PRACTICE_STORAGE_KEY, serializeAnswerPractice(after))
  fireEvent(window, new StorageEvent('storage', { key: ANSWER_PRACTICE_STORAGE_KEY }))
  expect(within(records).getByText(/설명할 수 있음/)).toBeTruthy()
  expect(within(records).queryByText('다시 볼 답 1개')).toBeNull()
  expect(records.querySelector('time')?.dateTime).toBe('2026-08-21')
})
