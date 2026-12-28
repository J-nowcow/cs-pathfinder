'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AnswerText } from './LocalHomeAnswer'
import { lessonForQuestion } from './growth-lessons'
import { deviceStudyModelName } from './home-dialog-context'
import {
  listQuestionStars, questionStarsEnabled, removeQuestionStar, stageQuestionDraft, usesLocalQuestionStars, watchQuestionStars, type QuestionStar,
} from './question-stars'
import { exampleForQuestion } from './sql/examples'
import './question-stars.css'

const savedDate = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short' })
const recentLimit = 5
const questionPreviewLimit = 115

function previewQuestion(question: string) {
  const compact = question.replace(/\s+/gu, ' ').trim()
  const characters = Array.from(compact)
  return characters.length > questionPreviewLimit
    ? characters.slice(0, questionPreviewLimit).join('').trimEnd() + '…'
    : compact
}

function StarDetails({ star, askAgain, deleteStar }: {
  star: QuestionStar
  askAgain: () => void
  deleteStar: () => void
}) {
  const sql = exampleForQuestion(star.question, star.answer)
  return <details className="sk-question-star-answer">
    <summary>답과 출처 보기</summary>
    {star.calculation && <>
      <h5>{star.calculation.fromInput ? '질문에 적은 설정값' : star.calculation.example ? '앞 예시의 값과 직접 계산한 결과' : '직접 계산한 결과'}</h5>
      <p><strong>{star.calculation.summary}</strong></p>
      <AnswerText answer={star.calculation.detail} />
    </>}
    {star.answer && <>
      <h5>{star.fromCatalog ? '별타래 해설' : '기기 AI의 설명'}</h5>
      {star.model && <p className="sk-question-star-muted">담을 때 쓴 모델 · {deviceStudyModelName[star.model]}</p>}
      {!star.fromCatalog && <p className="sk-question-star-muted">기기 AI의 설명에는 틀린 내용이 있을 수 있어요.</p>}
      <AnswerText answer={star.answer} />
    </>}
    {star.supplied && <p>질문에 적은 내용을 AI에 건넸어요.</p>}
    {!!star.sources.length && <>
      <h5>{star.fromCatalog ? '함께 찾은 자료' : 'AI에 건넨 참고 자료'}</h5>
      <ul>{star.sources.map(source => <li key={source.url}>
        <a href={source.url} target="_blank" rel="noopener noreferrer">{source.title}<span className="sr-only"> (새 탭)</span></a>
      </li>)}</ul>
    </>}
    {!star.sources.length && !star.supplied && star.answer && <p className="sk-question-star-muted">이 답에 연결된 참고 자료가 없어요.</p>}
    <div className="sk-question-star-record-actions">
      {(star.application || sql || lessonForQuestion(star.question)) && /^[a-f0-9]{64}$/.test(star.key) &&
        <a href={`/#growth/${star.key}`}>{star.application ? '홈에서 응용 문제 복습하기' : sql ? '홈에서 SQLite 실습하기' : '홈에서 이어서 풀기'}</a>}
      <button type="button" onClick={askAgain}>질문 다시 불러오기</button>
      <button type="button" onClick={deleteStar}>지우기</button>
    </div>
  </details>
}

export function QuestionStarRecords() {
  const [local, setLocal] = useState(false)
  const [stars, setStars] = useState<QuestionStar[]>()
  const [failed, setFailed] = useState(false)
  const [notice, setNotice] = useState('')
  const [confirm, setConfirm] = useState<QuestionStar>()
  const [deleting, setDeleting] = useState(false)
  const [deleteFailed, setDeleteFailed] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const newest = useRef<HTMLHeadingElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const router = useRouter()

  useEffect(() => {
    if (!matchMedia('(min-width: 801px)').matches) return
    const probe = new AbortController()
    const timeout = window.setTimeout(() => probe.abort(), 1_500)
    let active = true
    let refreshNumber = 0
    const refresh = async () => {
      const number = ++refreshNumber
      try {
        const rows = await listQuestionStars()
        if (active && number === refreshNumber) {
          if (rows.length) setLocal(true)
          setStars(rows)
          setFailed(false)
        }
      } catch {
        if (active && number === refreshNumber) setFailed(true)
      }
    }
    const stopWatching = watchQuestionStars(refresh)
    void refresh()
    if (usesLocalQuestionStars()) void questionStarsEnabled(probe.signal).then(enabled => {
      window.clearTimeout(timeout)
      if (active && enabled) setLocal(true)
    })
    return () => { active = false; window.clearTimeout(timeout); probe.abort(); stopWatching() }
  }, [])

  const loaded = stars !== undefined
  useEffect(() => {
    if (!local || !loaded) return
    const target = location.hash === '#recent-question-star' ? newest.current ?? heading.current
      : location.hash === '#saved-questions' ? heading.current : null
    if (!target) return
    target.focus({ preventScroll: true })
    target.scrollIntoView({ block: 'start' })
    // Focus the requested record on arrival and leave the current focus alone on updates.
  }, [local, loaded])

  function askAgain(question: string) {
    stageQuestionDraft(question)
    router.push('/#ask-a-question')
  }

  async function erase() {
    if (!confirm || deleting) return
    setDeleting(true)
    setDeleteFailed(false)
    try {
      await removeQuestionStar(confirm.key)
      setStars(rows => rows?.filter(star => star.key !== confirm.key))
      dialog.current?.close()
      heading.current?.focus({ preventScroll: true })
      setNotice('담은 문답 한 개를 지웠어요.')
    } catch {
      setDeleteFailed(true)
    } finally { setDeleting(false) }
  }

  if (!local) return null

  function entry(star: QuestionStar, index: number) {
    const preview = previewQuestion(star.question)
    return <li key={star.key}><article>
      <h4 id={index === 0 ? 'recent-question-star' : undefined} ref={index === 0 ? newest : undefined}
        tabIndex={index === 0 ? -1 : undefined}>{star.title || preview}</h4>
      {star.title && <p className="sk-question-star-question">{preview}</p>}
      {preview !== star.question && <details className="sk-question-star-full">
        <summary>질문 전체 보기</summary>
        <p className="sk-question-star-question">{star.question}</p>
      </details>}
      {star.note && <p className="sk-question-star-note"><strong>내 메모</strong> {star.note}</p>}
      <p className="sk-question-star-muted">담은 날 <time dateTime={new Date(star.savedAt).toISOString()}>{savedDate.format(star.savedAt)}</time></p>
      <StarDetails star={star} askAgain={() => askAgain(star.question)} deleteStar={() => {
        setConfirm(star)
        setDeleteFailed(false)
        setNotice('')
        dialog.current?.showModal()
      }} />
    </article></li>
  }

  return <section className="sk-question-star-records" id="saved-questions" aria-labelledby="saved-questions-title">
    <h3 id="saved-questions-title" ref={heading} tabIndex={-1}>담은 문답</h3>
    {failed ? <p role="status">담은 문답을 읽지 못했어요. 브라우저의 저장 설정을 확인해 주세요.</p>
      : stars?.length === 0 ? <p>아직 담은 문답이 없어요. <a href="/#ask-a-question">기술 질문하기</a></p>
        : stars === undefined && <p role="status">담은 문답을 읽고 있어요.</p>}
    {!failed && !!stars?.length && <>
      <ul className="sk-question-star-list">{stars.slice(0, recentLimit).map(entry)}</ul>
      {stars.length > recentLimit && <details className="sk-question-star-older">
        <summary>이전 문답 {stars.length - recentLimit}개 보기</summary>
        <ul className="sk-question-star-list">{stars.slice(recentLimit).map((star, index) => entry(star, index + recentLimit))}</ul>
      </details>}
    </>}
    <details className="sk-question-star-tips">
      <summary>보관·삭제 안내</summary>
      <p>문답은 이 브라우저 프로필에 보관해요. 같은 프로필을 쓰는 사람도 볼 수 있어요. 한 개씩 지우려면 ‘답과 출처 보기’를 열어 주세요.</p>
      <p>담은 문답은 기존 학습 기록의 백업에 들어가지 않아요. 기존 기록을 지워도 문답은 남아요. 브라우저 데이터를 지우면 담은 문답도 사라져요.</p>
    </details>
    <p className="sr-only" role="status">{notice}</p>
    <dialog ref={dialog} className="sk-question-star-dialog" aria-labelledby="delete-question-star-title"
      onCancel={event => { if (deleting) event.preventDefault() }}>
      <h2 id="delete-question-star-title">이 문답을 별에서 지울까요?</h2>
      <p className="sk-question-star-preview">{confirm?.title || confirm?.question}</p>
      {deleteFailed && <p role="alert">문답을 지우지 못했어요. 잠시 뒤 다시 시도해 주세요.</p>}
      <div className="sk-question-star-actions">
        <button type="button" onClick={() => dialog.current?.close()} disabled={deleting}>취소</button>
        <button type="button" className="sk-question-star-primary" onClick={erase} disabled={deleting}>{deleting ? '지우는 중…' : '문답 지우기'}</button>
      </div>
    </dialog>
  </section>
}
