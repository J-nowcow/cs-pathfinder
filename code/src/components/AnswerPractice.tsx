'use client'

import { Prose } from '@/components/Prose'
import { MAX_ANSWER_LENGTH } from '@/lib/answer-practice/storage'
import { useAnswerPractice } from './useAnswerPractice'

function reviewDateLabel(day: string): string {
  const [year, month, date] = day.split('-').map(Number)
  return `${year}년 ${month}월 ${date}일`
}

/** 면접 질문에 먼저 답하고, 필요할 때만 검증된 해설을 여는 자리. */
type Props = { nodeId: string; modelAnswer: string; publicBody?: boolean }

export function AnswerPractice(props: Props) {
  return <AnswerEditor key={props.nodeId} {...props} />
}

function AnswerEditor({ nodeId, modelAnswer, publicBody }: Props) {
  const {
    state, open, setOpen, text, textarea, saveStatus, reviewStatus: reviewSaveStatus, isComposing,
    editText, review, resolveConflict, retryDraft, onBlur, startComposition,
    finishComposition, discardDraft, changeOpenPreference,
  } = useAnswerPractice(nodeId)
  const reviewStatus = state.reviews[nodeId]?.status
  const nextReviewOn = state.reviews[nodeId]?.nextReviewOn

  return (
    <section aria-labelledby="answer-practice-title" className="space-y-3">
      <h2 id="answer-practice-title" className="sr-only">답변 연습</h2>
      <details
        open={open}
        onToggle={(event) => {
          const next = event.currentTarget.open
          setOpen(next)
          if (next) requestAnimationFrame(() => textarea.current?.focus())
        }}
        className="group rounded-xl border border-line bg-raised"
      >
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
          <span>내 답변 적어보기</span>
          <span className="flex items-center gap-2 text-[12px] font-normal text-faint">
            {text ? '초안 있음' : '접힘'}
            <span aria-hidden className="transition-transform group-open:rotate-180">⌄</span>
          </span>
        </summary>
        <div className="border-t border-line p-4">
          <label htmlFor={`answer-${nodeId}`} className="text-[13px] text-muted">
            실제 면접처럼 핵심부터 말해 보세요.
          </label>
          <textarea
            ref={textarea}
            id={`answer-${nodeId}`}
            value={text}
            maxLength={MAX_ANSWER_LENGTH}
            rows={7}
            onChange={(event) => editText(event.target.value)}
            onBlur={onBlur}
            onCompositionStart={startComposition}
            onCompositionEnd={(event) => finishComposition(event.currentTarget.value)}
            aria-describedby={`answer-save-${nodeId}`}
            className="mt-2 w-full resize-y rounded-lg border border-line bg-surface px-3 py-3 text-[15px] leading-[1.65] outline-none placeholder:text-faint focus:border-accent focus:ring-2 focus:ring-accent/20"
            placeholder="결론 → 이유 → 예시 순으로 적어 보세요."
          />
          <div className="mt-2 space-y-1 text-[12px] text-faint">
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={state.alwaysOpen}
                onChange={(event) => void changeOpenPreference(event.target.checked)}
              />
              다음 질문에서도 답변칸 펼치기
            </label>
            <span className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
              <span id={`answer-save-${nodeId}`} aria-live="polite" className="min-h-11 py-3">
                {isComposing ? '글자를 조합하는 중이에요.' : saveStatus === 'saved'
                  ? `이 브라우저에 자동 저장 · ${text.length.toLocaleString('ko-KR')}자`
                  : saveStatus === 'saving'
                    ? '저장 중…'
                    : saveStatus === 'conflict'
                      ? '다른 탭에서 이 초안이 바뀌었어요. 지금 입력은 여기에 남아 있어요.'
                      : saveStatus === 'outdated' ? '최신 기록을 확인하지 못했어요. 입력은 이 탭에 남아 있어요.'
                        : saveStatus === 'unreadable' ? '저장된 초안을 읽지 못했어요.'
                        : saveStatus === 'recovered' ? '이 탭에서 저장하지 못한 입력을 불러왔어요.'
                          : '저장하지 못했어요.'}
              </span>
              {text && saveStatus !== 'conflict' && saveStatus !== 'recovered' && (
                <button
                  type="button"
                  onClick={discardDraft}
                  className="min-h-11 whitespace-nowrap rounded-sm text-faint hover:text-warn focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  초안 지우기
                </button>
              )}
            </span>
          </div>
          {(saveStatus === 'failed' || saveStatus === 'outdated' || saveStatus === 'unreadable') && (
            <button type="button" className="min-h-11 text-sm text-accent" onClick={retryDraft}>초안 다시 확인하기</button>
          )}
          {(saveStatus === 'conflict' || saveStatus === 'recovered') && (
            <div className="flex flex-wrap gap-3 text-sm text-accent">
              <button type="button" className="min-h-11" onClick={() => resolveConflict(true)}>내 입력으로 다시 저장하기</button>
              <button type="button" className="min-h-11" onClick={() => resolveConflict(false)}>저장된 초안 불러오기</button>
            </div>
          )}
        </div>
      </details>

      <details className="group rounded-xl border border-line">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
          <span>모범답안 확인하기</span>
          <span className="flex items-center gap-2 text-[12px] font-normal text-faint">
            내 답변 뒤에 열어보세요
            <span aria-hidden className="transition-transform group-open:rotate-180">⌄</span>
          </span>
        </summary>
        <div className="border-t border-line px-4 py-5 sm:px-5">
          <Prose body={modelAnswer} publicId={publicBody ? nodeId : undefined} />
          {text && (
            <div className="mt-5 border-t border-line pt-4">
              <p className="text-[13px] font-medium">내 답과 비교해 보니 어떤가요?</p>
              <p className="mt-1 text-[12px] text-muted">점수 대신 다음 복습에 필요한 표시만 남깁니다.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  aria-pressed={reviewStatus === 'needs-review'}
                  disabled={reviewSaveStatus === 'saving'}
                  onClick={() => void review('needs-review')}
                  className="min-h-11 rounded-lg border border-line px-3 text-[13px] aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  다시 볼래요
                </button>
                <button
                  type="button"
                  aria-pressed={reviewStatus === 'understood'}
                  disabled={reviewSaveStatus === 'saving'}
                  onClick={() => void review('understood')}
                  className="min-h-11 rounded-lg border border-line px-3 text-[13px] aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  설명할 수 있어요
                </button>
              </div>
              {reviewSaveStatus !== 'saved' && (
                <p role="status" className="mt-2 text-sm text-muted">
                  {reviewSaveStatus === 'saving' ? '복습일을 저장하는 중이에요.'
                    : reviewSaveStatus === 'conflict' ? '다른 탭의 기록을 불러왔어요. 복습을 표시하려면 다시 눌러 주세요.'
                      : reviewSaveStatus === 'outdated' ? '최신 기록을 확인하지 못했어요. 복습일을 저장하려면 다시 눌러 주세요.'
                      : '복습일을 저장하지 못했어요. 다시 눌러 주세요.'}
                </p>
              )}
            </div>
          )}
        </div>
      </details>
      {nextReviewOn && (
        <p role="status" aria-live="polite" className="px-1 text-[12px] text-muted">
          다음 복습일 {reviewDateLabel(nextReviewOn)}
        </p>
      )}
    </section>
  )
}
