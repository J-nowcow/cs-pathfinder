'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { acceptedApplication, presentApplication, type StudyApplication } from './applied-study'
import { questionSnapshot, usesLocalQuestionStars, type QuestionStar } from './question-stars'
import { SaveQuestionStar } from './SaveQuestionStar'
import type { AnswerTurn } from './useLocalHomeAnswer'
import { SqlPracticeDialog } from './sql/SqlPractice'
import { exampleForQuestion, replaySavedStudy } from './sql/examples'

type Props = { turn: AnswerTurn; star?: never } | { star: QuestionStar; turn?: never }
type Status = 'idle' | 'loading' | 'queued' | 'unavailable' | 'no-answer'

async function loadExercise(turn: AnswerTurn, signal: AbortSignal, status: (value: Status) => void) {
  const response = await fetch('/__starskein_local_answer', {
    method: 'POST', cache: 'no-store', credentials: 'omit', signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...turn.input, question: turn.question, mode: 'apply', answer: turn.answer }),
  })
  if (!response.ok || !response.body || !response.headers.get('content-type')?.startsWith('application/x-ndjson')) return
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  let exercise: StudyApplication | undefined
  try {
    for (;;) {
      const next = await reader.read()
      if (next.done) return
      buffer += next.value
      if (buffer.length > 16_000) return
      let end
      while ((end = buffer.indexOf('\n')) >= 0) {
        const event = JSON.parse(buffer.slice(0, end))
        buffer = buffer.slice(end + 1)
        if (event.type === 'queued') status('queued')
        if (event.type === 'started') status('loading')
        if (event.type === 'error') {
          if (event.code === 'no-answer' || event.code === 'incomplete') status('no-answer')
          return
        }
        if (event.type === 'application') {
          if (exercise) return
          exercise = acceptedApplication(event.value, turn.question, turn.answer || turn.evidence?.calculation?.detail || '')
          if (!exercise) {
            status('no-answer')
            return
          }
        }
        if (event.type === 'done') return exercise
      }
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
}

export function AppliedStudyDialog(props: Props) {
  const { turn } = props
  const saved = props.star?.application
  if (saved?.version === 2) return <SqlPracticeDialog initial={saved.kind} savedExample={replaySavedStudy(saved)}
    label="응용 문제 복습하기" />
  const snapshot = turn && questionSnapshot(turn)
  const sql = turn && exampleForQuestion(turn.question, turn.answer, turn.input?.history.at(-1)?.question ?? '')
  if (sql && snapshot) return <SqlPracticeDialog initial={sql} label="새 상황에 써 보기"
    back="답변으로 돌아가기" afterRun={<SaveQuestionStar snapshot={snapshot} />} />
  return <GeneratedStudyDialog {...props} />
}

function GeneratedStudyDialog({ turn, star }: Props) {
  const id = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const request = useRef<AbortController | null>(null)
  const [exercise, setExercise] = useState<StudyApplication>()
  const [status, setStatus] = useState<Status>('idle')
  const [selected, setSelected] = useState<number>()
  const [revealed, setRevealed] = useState(false)
  const application = star?.application ?? exercise
  const problem = application && presentApplication(application)
  const checked = application?.version === 2
  const selection = selected === undefined ? undefined : problem?.choices[selected]
  const snapshot = turn && questionSnapshot(turn)
  const sql = star && exampleForQuestion(star.question, star.answer)
  const fromCalculation = turn?.evidence?.calculation ?? star?.calculation
  const sources = snapshot?.sources ?? star?.sources ?? []
  const evidence = <>
    {fromCalculation && <details>
      <summary>원래 문답에서 확인한 값</summary>
      <p>{fromCalculation.summary}</p>
      <p>{fromCalculation.detail}</p>
    </details>}
    {!!sources.length && <details>
      <summary>원래 문답에 연결된 자료</summary>
      <ul>{sources.map(({ url, title }, index) => <li key={index}>
        <a href={url} target="_blank" rel="noopener noreferrer">{title}</a>
      </li>)}</ul>
    </details>}
  </>

  function abort() {
    const current = request.current
    request.current = null
    current?.abort()
  }

  useEffect(() => {
    function leave() {
      abort()
      dialog.current?.close()
    }
    window.addEventListener('pagehide', leave)
    return () => {
      abort()
      window.removeEventListener('pagehide', leave)
    }
  }, [])

  async function generate() {
    if (!turn || !usesLocalQuestionStars() || request.current) return
    const active = new AbortController()
    request.current = active
    setStatus('loading')
    let failure: Status = 'unavailable'
    try {
      const result = await loadExercise(turn, active.signal, value => {
        if (value === 'no-answer') failure = value
        else if (request.current === active) setStatus(value)
      })
      if (request.current !== active) return
      if (result) setExercise(result)
      setStatus(result ? 'idle' : failure)
    } catch {
      if (request.current === active) setStatus('unavailable')
    } finally {
      if (request.current === active) request.current = null
    }
  }

  function open() {
    setSelected(undefined)
    setRevealed(false)
    dialog.current?.showModal()
    title.current?.focus({ preventScroll: true })
    if (!problem) void generate()
  }

  function close() {
    abort()
    dialog.current?.close()
  }

  return <>
    <button type="button" ref={trigger} aria-haspopup="dialog" className={star ? 'sk-growth-primary' : undefined}
      onClick={open}>{star ? '응용 문제 복습하기' : '새 상황에 써 보기'} <span aria-hidden="true">→</span></button>
    <dialog className="sk-growth-dialog sk-applied-study" ref={dialog} aria-labelledby={id} onCancel={event => {
      event.preventDefault()
      close()
    }} onClose={() => {
      if (!dialog.current?.open) trigger.current?.focus({ preventScroll: true })
    }}>
      <div className="sk-growth-dialog-top">
        <span>{checked ? '동작을 확인한 예시' : '기기 AI 예시'}</span>
        <button type="button" className="sk-growth-link" onClick={close}>{star ? '복습 닫기' : '답변으로 돌아가기'}</button>
      </div>
      <h2 id={id} ref={title} tabIndex={-1}>{star ? '담은 응용 문제' : '새 상황에 써 보기'}</h2>
      {star && <p className="sk-ai-note">{star.question}</p>}
      {sql && <SqlPracticeDialog initial={sql} back="담은 문제로 돌아가기" />}
      {!problem && <p role="status">{status === 'queued' ? '기기 AI가 차례를 기다리고 있어요.'
        : status === 'loading' ? '이 문답으로 응용 문제를 만들고 있어요.'
          : status === 'no-answer' ? '이 문답의 조건에 맞는 응용 문제를 확인하지 못했어요.'
            : status === 'unavailable' ? '지금은 응용 문제를 만들 수 없어요.' : ''}</p>}
      {!problem && (status === 'no-answer' || status === 'unavailable') && <>
        {evidence}
        <button type="button" className="sk-growth-link" onClick={() => void generate()}>응용 문제 다시 만들기</button>
      </>}
      {problem && <>
        <p className="sk-ai-note">{checked ? 'AI가 만든 연습 데이터에 적힌 조건을 적용해 결과를 확인해요.' : 'AI가 만든 문제와 풀이에는 틀린 내용이 있을 수 있어요.'}</p>
        <p>{problem.situation}</p>
        <h3>{problem.decision}</h3>
        <div className="sk-growth-picks" role="group" aria-label={checked ? '예상 결과 고르기' : '해 볼 행동 고르기'}>
          {problem.choices.map(({ action }, index) => <button key={action} type="button"
            aria-pressed={selected === index} onClick={() => { setSelected(index); setRevealed(false) }}>{action}</button>)}
        </div>
        {!revealed && <div className="sk-growth-modal-actions">
          <button type="button" className="sk-growth-primary" disabled={selected === undefined}
            onClick={() => setRevealed(true)}>선택의 결과 보기</button>
        </div>}
        <div aria-live="polite">{revealed && selection && <div className="sk-growth-feedback">
          <h3>{checked ? '확인한 결과' : 'AI 풀이 예시'}</h3>
          <p><strong>{selection.action}</strong> {selection.outcome}</p>
          {problem.choices.filter((_, index) => index !== selected).map(({ action, outcome }) =>
            <p key={action}><strong>{action}</strong> {outcome}</p>)}
          <p>{problem.reasoning}</p>
          {evidence}
        </div>}</div>
        {revealed && snapshot && application && <SaveQuestionStar snapshot={{ ...snapshot, application }} />}
      </>}
    </dialog>
  </>
}
