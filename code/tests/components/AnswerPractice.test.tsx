// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { installBrowserLocks } from '../helpers/browser-locks'
import { AnswerPractice } from '@/components/AnswerPractice'
import * as answerRevision from '@/lib/answer-practice/revision'
import {
  ANSWER_PRACTICE_STORAGE_KEY,
  LEGACY_ANSWER_PRACTICE_STORAGE_KEY,
  deserializeAnswerPractice,
  draftBase,
  readAnswerPractice,
  saveAnswerDraft,
  saveAnswerReview,
} from '@/lib/answer-practice/storage'

vi.mock('@/lib/answer-practice/revision', async () => {
  const { mockAnswerRevision } = await import('../helpers/answer-revision')
  return mockAnswerRevision()
})

let restoreLocks: () => void
beforeEach(() => {
  window.localStorage.clear()
  window.sessionStorage.clear()
  window.sessionStorage.removeItem('test.answer-fence')
  restoreLocks = installBrowserLocks()
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  restoreLocks()
})

describe('면접 답변 연습', () => {
  it('답변칸과 모범답안은 처음에 접혀 있다', () => {
    render(<AnswerPractice nodeId="q1" modelAnswer="모범답안" />)
    expect(screen.getByText('내 답변 적어보기').closest('details')?.open).toBe(false)
    expect(screen.getByText('모범답안 확인하기').closest('details')?.open).toBe(false)
  })

  it('쓴 답변을 현재 브라우저에 질문별로 저장한다', async () => {
    const user = userEvent.setup()
    render(<AnswerPractice nodeId="q1" modelAnswer="모범답안" />)
    await user.click(screen.getByText('내 답변 적어보기'))
    await user.type(screen.getByRole('textbox'), '핵심 답변')

    await waitFor(() => {
      const state = deserializeAnswerPractice(
        window.localStorage.getItem(ANSWER_PRACTICE_STORAGE_KEY),
      )
      expect(state.drafts.q1.text).toBe('핵심 답변')
    })
    expect(screen.getByText(/이 브라우저에 자동 저장/)).toBeTruthy()
  })

  it('이전 버전 초안과 자기 점검을 잃지 않고 이어 쓴다', async () => {
    window.localStorage.setItem(LEGACY_ANSWER_PRACTICE_STORAGE_KEY, JSON.stringify({
      version: 1,
      drafts: {
        q1: {
          text: '예전 답',
          updatedAt: '2026-08-13T00:00:00Z',
          reviewStatus: 'needs-review',
          reviewedAt: '2026-08-13T00:01:00Z',
        },
      },
    }))
    const user = userEvent.setup()
    render(<AnswerPractice nodeId="q1" modelAnswer="모범답안" />)

    await user.click(screen.getByText('내 답변 적어보기'))
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('예전 답')
    await user.type(screen.getByRole('textbox'), ' 이어쓰기')
    await waitFor(() => {
      const state = deserializeAnswerPractice(window.localStorage.getItem(ANSWER_PRACTICE_STORAGE_KEY))
      expect(state.drafts.q1.text).toBe('예전 답 이어쓰기')
      expect(state.reviews.q1.status).toBe('needs-review')
    })
  })

  it('초안을 직접 지울 수 있다', async () => {
    const user = userEvent.setup()
    render(<AnswerPractice nodeId="q1" modelAnswer="모범답안" />)
    await user.click(screen.getByText('내 답변 적어보기'))
    await user.type(screen.getByRole('textbox'), '지울 답변')
    await user.click(screen.getByRole('button', { name: '초안 지우기' }))

    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('')
    await waitFor(() => expect(readAnswerPractice().drafts.q1).toBeUndefined())
  })

  it('자동 저장을 기다리기 전에 화면을 떠나도 마지막 입력을 보존한다', async () => {
    const user = userEvent.setup()
    const view = render(<AnswerPractice nodeId="q1" modelAnswer="모범답안" />)
    await user.click(screen.getByText('내 답변 적어보기'))
    await user.type(screen.getByRole('textbox'), '떠나기 직전 답')
    view.unmount()

    await waitFor(() => expect(readAnswerPractice().drafts.q1?.text).toBe('떠나기 직전 답'))
  })

  it('탭을 닫는 순간에도 기다리던 자동 저장을 마친다', async () => {
    const user = userEvent.setup()
    render(<AnswerPractice nodeId="q1" modelAnswer="모범답안" />)
    await user.click(screen.getByText('내 답변 적어보기'))
    await user.type(screen.getByRole('textbox'), '탭 닫기 직전 답')
    await act(async () => { window.dispatchEvent(new Event('pagehide')) })

    await waitFor(() => expect(readAnswerPractice().drafts.q1?.text).toBe('탭 닫기 직전 답'))
    await waitFor(() => expect(screen.getByText(/이 브라우저에 자동 저장/)).toBeTruthy())
  })

  it('브라우저 저장소가 막히면 저장 실패를 숨기지 않는다', async () => {
    vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new Error('quota exceeded')
    })
    const user = userEvent.setup()
    render(<AnswerPractice nodeId="q1" modelAnswer="모범답안" />)
    await user.click(screen.getByText('내 답변 적어보기'))
    await user.type(screen.getByRole('textbox'), '저장할 답')

    await waitFor(() => expect(screen.getByText('저장하지 못했어요.')).toBeTruthy())
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('저장할 답')
  })

  it('새로고침 뒤 탭의 미저장 입력을 보여 주고 선택하기 전까지 저장본을 유지한다', async () => {
    const before = readAnswerPractice()
    await saveAnswerDraft('q1', '이미 저장한 답', draftBase(before, 'q1'))
    window.sessionStorage.setItem('csqt.answer-practice.pending:q1', JSON.stringify({ id: 'fixture', text: '새로고침 전 입력' }))
    const user = userEvent.setup()
    render(<AnswerPractice nodeId="q1" modelAnswer="모범답안" />)

    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('새로고침 전 입력')
    expect(readAnswerPractice().drafts.q1.text).toBe('이미 저장한 답')
    await user.click(screen.getByRole('button', { name: '내 입력으로 다시 저장하기' }))
    await waitFor(() => expect(readAnswerPractice().drafts.q1.text).toBe('새로고침 전 입력'))
    await waitFor(() => expect(window.sessionStorage.getItem('csqt.answer-practice.pending:q1')).toBeNull())
  })

  it('keeps composing input out of confirmed storage and drops a cancelled composition', async () => {
    await saveAnswerDraft('q1', '기존 답', {})
    const user = userEvent.setup()
    render(<AnswerPractice nodeId="q1" modelAnswer="모범답안" />)
    await user.click(screen.getByText('내 답변 적어보기'))
    const editor = screen.getByRole('textbox')
    const key = 'csqt.answer-practice.pending:q1'
    fireEvent.compositionStart(editor)
    fireEvent.change(editor, { target: { value: '기존 답한' } })
    expect(JSON.parse(sessionStorage.getItem(key)!).text).toBe('기존 답한')
    expect(readAnswerPractice().drafts.q1.text).toBe('기존 답')

    fireEvent.compositionEnd(editor, { target: { value: '기존 답' }, data: '' })
    expect(sessionStorage.getItem(key)).toBeNull()
    expect(readAnswerPractice().drafts.q1.text).toBe('기존 답')
  })

  it('discards a composing buffer after the saved draft was deleted elsewhere', async () => {
    await saveAnswerDraft('q1', '기존 답', {})
    const state = readAnswerPractice()
    sessionStorage.setItem('csqt.answer-practice.pending:q1', JSON.stringify({
      id: 'fixture', text: '기존 답한', compositionBase: draftBase(state, 'q1'),
    }))
    await saveAnswerDraft('q1', '', draftBase(state, 'q1'))
    vi.spyOn(performance, 'getEntriesByType').mockReturnValue([{ type: 'reload' } as PerformanceNavigationTiming])

    const user = userEvent.setup()
    render(<AnswerPractice nodeId="q1" modelAnswer="모범답안" />)
    await user.click(screen.getByText('내 답변 적어보기'))
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('')
    expect(sessionStorage.getItem('csqt.answer-practice.pending:q1')).toBeNull()
  })

  it('설정을 켜면 다음 질문의 답변칸도 펼친다', async () => {
    const user = userEvent.setup()
    const first = render(<AnswerPractice nodeId="q1" modelAnswer="답" />)
    await user.click(screen.getByText('내 답변 적어보기'))
    await user.click(screen.getByRole('checkbox'))
    await waitFor(() => expect(readAnswerPractice().alwaysOpen).toBe(true))
    first.unmount()

    render(<AnswerPractice nodeId="q2" modelAnswer="답" />)
    expect(screen.getByText('내 답변 적어보기').closest('details')?.open).toBe(true)
  })

  it('모범답안을 열기 전에는 본문을 보여주지 않는다', async () => {
    const user = userEvent.setup()
    render(<AnswerPractice nodeId="q1" modelAnswer="검증된 모범답안" />)
    const details = screen.getByText('모범답안 확인하기').closest('details')!
    expect(details.open).toBe(false)
    await user.click(screen.getByText('모범답안 확인하기'))
    expect(details.open).toBe(true)
    expect(screen.getByText('검증된 모범답안')).toBeTruthy()
  })

  it('모범답안과 비교한 결과를 점수 없이 복습 표시로 남긴다', async () => {
    const user = userEvent.setup()
    render(<AnswerPractice nodeId="q1" modelAnswer="검증된 모범답안" />)
    await user.click(screen.getByText('내 답변 적어보기'))
    await user.type(screen.getByRole('textbox'), '내 답')
    await user.click(screen.getByText('모범답안 확인하기'))
    await user.click(screen.getByRole('button', { name: '다시 볼래요' }))

    await waitFor(() => expect(readAnswerPractice().reviews.q1?.status).toBe('needs-review'))
    expect(screen.getByRole('button', { name: '다시 볼래요' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('status').textContent).toMatch(/다음 복습일 \d{4}년 \d{1,2}월 \d{1,2}일/)
    expect(screen.queryByText(/점$/)).toBeNull()
  })
})

it('keeps independently queued drafts, reviews, and settings in one browser record', async () => {
  const start = readAnswerPractice()
  const [one, two] = await Promise.all([
    saveAnswerDraft('q1', '합성 초안 A', draftBase(start, 'q1')),
    saveAnswerDraft('q2', '합성 초안 B', draftBase(start, 'q2')),
  ])
  expect(one.status).toBe('saved')
  expect(two.status).toBe('saved')
  await Promise.all([
    saveAnswerReview('q1', 'needs-review', undefined),
    saveAnswerDraft('q2', '바뀐 합성 초안 B', draftBase(readAnswerPractice(), 'q2')),
    saveAnswerReview('q2', 'understood', undefined),
  ])
  expect(readAnswerPractice().drafts.q1.text).toBe('합성 초안 A')
  expect(readAnswerPractice().drafts.q2.text).toBe('바뀐 합성 초안 B')
  expect(readAnswerPractice().reviews.q1.status).toBe('needs-review')
  expect(readAnswerPractice().reviews.q2.status).toBe('understood')
})

it('rejects a stale save after another tab creates and deletes the same question’s draft', async () => {
  const start = readAnswerPractice()
  await saveAnswerDraft('q1', '저장할 답', draftBase(start, 'q1'))
  await saveAnswerReview('q1', 'needs-review', undefined)
  await saveAnswerDraft('q1', '', draftBase(readAnswerPractice(), 'q1'))
  expect((await saveAnswerDraft('q1', '옛 탭에 남은 답', draftBase(start, 'q1'))).status).toBe('conflict')
  expect((await saveAnswerDraft('q2', '다른 질문 답', draftBase(start, 'q2'))).status).toBe('saved')
  expect(readAnswerPractice().drafts.q1).toBeUndefined()
  expect(readAnswerPractice().reviews.q1.status).toBe('needs-review')
})

it('leaves unreadable browser data intact and offers a retry for a failed review choice', async () => {
  const old = '{broken'
  localStorage.setItem(ANSWER_PRACTICE_STORAGE_KEY, old)
  expect((await saveAnswerDraft('q1', '합성 입력', {})).status).toBe('failed')
  expect(localStorage.getItem(ANSWER_PRACTICE_STORAGE_KEY)).toBe(old)
  localStorage.removeItem(ANSWER_PRACTICE_STORAGE_KEY)
  await saveAnswerDraft('q1', '이미 저장한 답', {})
  await saveAnswerReview('q1', 'needs-review', undefined)
  const before = readAnswerPractice().reviews.q1
  const user = userEvent.setup()
  render(<AnswerPractice nodeId="q1" modelAnswer="답" />)
  await user.click(screen.getByText('모범답안 확인하기'))
  const write = vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => { throw new Error('quota') })
  await user.click(screen.getByRole('button', { name: '설명할 수 있어요' }))
  await waitFor(() => expect(screen.getByText(/복습일을 저장하지 못했어요/)).toBeTruthy())
  expect(readAnswerPractice().reviews.q1).toEqual(before)
  expect(screen.getByRole('button', { name: '다시 볼래요' }).getAttribute('aria-pressed')).toBe('true')
  write.mockRestore()
  await user.click(screen.getByRole('button', { name: '설명할 수 있어요' }))
  await waitFor(() => expect(readAnswerPractice().reviews.q1.status).toBe('understood'))
  expect(screen.getByRole('button', { name: '설명할 수 있어요' }).getAttribute('aria-pressed')).toBe('true')
})

it('does not write from an older localStorage snapshot even with the write lock', async () => {
  const key = ANSWER_PRACTICE_STORAGE_KEY
  expect((await saveAnswerDraft('q1', '합성 초안 A', {})).status).toBe('saved')
  const stale = localStorage.getItem(key)
  expect((await saveAnswerDraft('q2', '합성 초안 B', {})).status).toBe('saved')
  const latest = localStorage.getItem(key)
  const read = localStorage.getItem.bind(localStorage)
  const snapshot = vi.spyOn(localStorage, 'getItem')
    .mockImplementation((name) => name === key ? stale : read(name))
  const write = vi.spyOn(localStorage, 'setItem')
  expect((await saveAnswerReview('q1', 'needs-review', undefined)).status).toBe('outdated')
  expect(write).not.toHaveBeenCalled()
  snapshot.mockRestore()
  expect(localStorage.getItem(key)).toBe(latest)
  expect((await saveAnswerReview('q1', 'needs-review', undefined)).status).toBe('saved')
  expect((await saveAnswerReview('q2', 'understood', undefined)).status).toBe('saved')
  expect(Object.keys(readAnswerPractice().drafts)).toHaveLength(2)
  expect(Object.keys(readAnswerPractice().reviews)).toHaveLength(2)
})

it('does not carry a queued draft into storage that was cleared while the editor was open', async () => {
  expect((await saveAnswerDraft('q1', '초기화할 합성 답', {})).status).toBe('saved')
  const beforeClear = draftBase(readAnswerPractice(), 'q2')
  localStorage.clear()
  sessionStorage.removeItem('test.answer-fence')
  expect((await saveAnswerDraft('q2', '초기화 전 대기 입력', beforeClear)).status).toBe('outdated')
  expect(localStorage.getItem(ANSWER_PRACTICE_STORAGE_KEY)).toBeNull()
  expect((await saveAnswerDraft('q2', '초기화 후 새 입력', draftBase(readAnswerPractice(), 'q2'))).status).toBe('saved')
})

it('does not write the previous browser record after storage is cleared during the reservation', async () => {
  expect((await saveAnswerDraft('q1', '초기화 전 합성 초안', {})).status).toBe('saved')
  const base = draftBase(readAnswerPractice(), 'q2')
  const writeRevision = answerRevision.writeAnswerRevision
  vi.spyOn(answerRevision, 'writeAnswerRevision').mockImplementationOnce(async (database, value) => {
    await writeRevision(database, value)
    localStorage.clear()
  })
  expect((await saveAnswerDraft('q2', '초기화 전 새 입력', base)).status).toBe('outdated')
  expect(localStorage.getItem(ANSWER_PRACTICE_STORAGE_KEY)).toBeNull()
})
