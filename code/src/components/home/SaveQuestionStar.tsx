'use client'

import { useId, useRef, useState, type FormEvent } from 'react'
import {
  questionStarNoteLimit, questionStarsHref, questionStarTitleLimit, saveQuestionStar, type QuestionSnapshot,
} from './question-stars'
import './question-stars.css'

export function SaveQuestionStar({ snapshot }: { snapshot: QuestionSnapshot }) {
  const label = useId()
  const info = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const busy = useRef(false)
  const composing = useRef(false)
  const [saving, setSaving] = useState(false)
  const [result, setResult] = useState<'idle' | 'saved' | 'existing'>('idle')
  const [failed, setFailed] = useState(false)
  const labelText = snapshot.application ? '문답과 응용 문제 담기' : '내 별에 담기'

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (composing.current || busy.current) return
    busy.current = true
    setSaving(true)
    setFailed(false)
    const fields = new FormData(event.currentTarget)
    try {
      const outcome = await saveQuestionStar(snapshot, String(fields.get('title') ?? ''), String(fields.get('note') ?? ''))
      setResult(outcome)
      dialog.current?.close()
    } catch {
      setFailed(true)
    } finally {
      busy.current = false
      setSaving(false)
    }
  }

  return <div className="sk-question-star-save">
    <button type="button" className="sk-question-star-control" onClick={() => dialog.current?.showModal()}>
      <span aria-hidden="true">{result === 'idle' ? '☆' : '✦'}</span> {labelText}
    </button>
    {result !== 'idle' && <span role="status">
      {snapshot.application
        ? result === 'saved' ? '문답과 응용 문제를 담았어요.' : '이 문답에 이미 응용 문제가 있어요.'
        : result === 'saved' ? '문답을 담았어요.' : '이미 담은 문답이에요. 기존 제목과 메모는 그대로예요.'}{' '}
      <a href={questionStarsHref}>담은 문답 보기</a>
    </span>}
    <dialog ref={dialog} className="sk-question-star-dialog" aria-labelledby={label} aria-describedby={info}
      onCancel={event => { if (busy.current) event.preventDefault() }}
      onClose={() => {
        dialog.current?.querySelector('form')?.reset()
        composing.current = false
        setFailed(false)
      }}>
      <form onSubmit={save} onCompositionStart={() => { composing.current = true }}
        onCompositionEnd={() => { composing.current = false }}
        onKeyDown={event => {
          if (event.key === 'Enter' && (composing.current || event.nativeEvent.isComposing || event.keyCode === 229)) event.preventDefault()
        }}>
        <h2 id={label}>{labelText}</h2>
        <p id={info}>{snapshot.application
          ? '‘담기’를 누르면 문답과 응용 문제를 이 브라우저 프로필에만 보관해요. 같은 프로필을 쓰는 사람도 볼 수 있어요.'
          : snapshot.fromCatalog
            ? '‘담기’를 누르면 질문과 찾은 자료를 이 브라우저 프로필에만 보관해요. 같은 프로필을 쓰는 사람도 볼 수 있어요.'
            : '‘담기’를 누르면 지금 질문과 답, 표시된 출처를 이 브라우저 프로필에만 보관해요. 같은 프로필을 쓰는 사람도 볼 수 있어요.'}</p>
        <p className="sk-question-star-preview">{snapshot.question}</p>
        <label>나중에 찾을 제목 <span>(선택)</span>
          <input name="title" maxLength={questionStarTitleLimit} autoComplete="off" placeholder="예: 연결을 기다릴 때" />
        </label>
        <label>기억해 둘 한 줄 <span>(선택)</span>
          <input name="note" maxLength={questionStarNoteLimit} autoComplete="off" />
        </label>
        {failed && <p role="alert">문답을 담지 못했어요. 브라우저의 저장 설정을 확인하거나 다시 시도해 주세요.</p>}
        <div className="sk-question-star-actions">
          <button type="button" onClick={() => dialog.current?.close()} disabled={saving}>취소</button>
          <button type="submit" className="sk-question-star-primary" disabled={saving}>{saving ? '담는 중…' : '담기'}</button>
        </div>
      </form>
    </dialog>
  </div>
}
