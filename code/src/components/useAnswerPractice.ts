'use client'

import { useEffect, useRef, useState } from 'react'
import {
  draftBase,
  emptyAnswerPractice,
  observeAnswerPractice,
  readAnswerPractice,
  saveAnswerDraft,
  saveAnswerOpenPreference,
  saveAnswerReview,
  type AnswerReviewStatus,
  type DraftBase,
} from '@/lib/answer-practice/storage'

type SaveStatus = 'saved' | 'saving' | 'failed' | 'conflict' | 'recovered'
type PendingDraft = { text: string; id: string }

function readPendingDraft(key: string): PendingDraft | null {
  try {
    const draft = JSON.parse(window.sessionStorage.getItem(key) ?? 'null')
    if (typeof draft?.text === 'string' && typeof draft.id === 'string') return draft
  } catch {
    // The editor can still keep unsaved input in memory.
  }
  return null
}

function clearPendingDraft(key: string, draft: PendingDraft | null) {
  try {
    if (draft && readPendingDraft(key)?.id === draft.id) window.sessionStorage.removeItem(key)
  } catch {
    // The confirmed record is already available from localStorage.
  }
}

/** Keep the editor buffer separate from the confirmed browser records. */
export function useAnswerPractice(nodeId: string) {
  const recoveryKey = `csqt.answer-practice.pending:${nodeId}`
  const [state, setState] = useState(emptyAnswerPractice)
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [saveStatus, setSaveStatus] = useState<SaveStatus | 'unreadable'>('saved')
  const [reviewStatus, setReviewStatus] = useState<SaveStatus>('saved')
  const textarea = useRef<HTMLTextAreaElement>(null)
  const composing = useRef(false)
  const conflicted = useRef(false)
  const initialized = useRef(false)
  const recovered = useRef(false)
  const base = useRef<DraftBase>({})
  const pending = useRef<PendingDraft | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const inFlight = useRef<Promise<boolean> | null>(null)
  const reviewing = useRef(false)

  function refresh() {
    try {
      const latest = readAnswerPractice()
      setState(latest)
      if (!initialized.current) {
        setOpen(latest.alwaysOpen)
        initialized.current = true
      }
      // A background tab must not change the controlled value or move the caret.
      if (!pending.current && !composing.current && document.activeElement !== textarea.current) {
        base.current = draftBase(latest, nodeId)
        setText(base.current.draft?.text ?? '')
        setSaveStatus('saved')
      }
    } catch {
      if (!pending.current && !inFlight.current) setSaveStatus('unreadable')
    }
  }

  function showConfirmed(committed: ReturnType<typeof emptyAnswerPractice>) {
    try { setState(readAnswerPractice()) }
    catch { setState(committed) }
  }

  function stopTimer() {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
  }

  function flushDraft(): Promise<boolean> {
    stopTimer()
    if (composing.current || conflicted.current) return Promise.resolve(false)
    if (inFlight.current) return inFlight.current.then((saved) => saved && flushDraft())
    const change = pending.current
    if (!change) return Promise.resolve(true)
    setSaveStatus('saving')
    const write = saveAnswerDraft(nodeId, change.text, base.current).then((result) => {
      inFlight.current = null
      if (result.status !== 'failed') showConfirmed(result.state)
      if (result.status !== 'saved') {
        conflicted.current = result.status === 'conflict'
        setSaveStatus(result.status)
        return false
      }
      base.current = draftBase(result.state, nodeId)
      clearPendingDraft(recoveryKey, change)
      if (pending.current !== change) return flushDraft()
      pending.current = null
      setSaveStatus('saved')
      return true
    })
    inFlight.current = write
    return write
  }

  useEffect(() => {
    refresh()
    if (!recovered.current) {
      recovered.current = true
      const draft = readPendingDraft(recoveryKey)
      if (draft) {
        if (initialized.current && draft.text === (base.current.draft?.text ?? '')) {
          clearPendingDraft(recoveryKey, draft)
        } else {
          pending.current = draft
          conflicted.current = true
          setText(draft.text)
          setOpen(true)
          setSaveStatus('recovered')
        }
      }
    }
    const unsubscribe = observeAnswerPractice(refresh)
    const flush = () => { void flushDraft() }
    const hidden = () => { if (document.hidden) flush() }
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      unsubscribe()
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', hidden)
      flush()
    }
    // The question id keys the editor. All pending writes belong to this instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodeId])

  function editText(value: string, deferred = true) {
    setText(value)
    stopTimer()
    if (composing.current) return
    const change = { text: value, id: crypto.randomUUID() }
    pending.current = change
    try {
      window.sessionStorage.setItem(recoveryKey, JSON.stringify(change))
    } catch {
      // Storage may be blocked. Keep the live editor buffer until the write can be retried.
    }
    if (conflicted.current) return
    setSaveStatus('saving')
    if (deferred) timer.current = setTimeout(() => { void flushDraft() }, 300)
    else void flushDraft()
  }

  async function review(status: AnswerReviewStatus) {
    if (reviewing.current) return
    reviewing.current = true
    setReviewStatus('saving')
    try {
      if (!await flushDraft()) {
        setReviewStatus('failed')
        return
      }
      const result = await saveAnswerReview(nodeId, status, state.reviews[nodeId])
      if (result.status !== 'failed') showConfirmed(result.state)
      setReviewStatus(result.status)
    } finally {
      reviewing.current = false
    }
  }

  function resolveConflict(keepInput: boolean) {
    try {
      const latest = readAnswerPractice()
      base.current = draftBase(latest, nodeId)
      conflicted.current = false
      setState(latest)
      if (keepInput) void flushDraft()
      else {
        clearPendingDraft(recoveryKey, pending.current)
        pending.current = null
        setText(base.current.draft?.text ?? '')
        setSaveStatus('saved')
      }
    } catch {
      setSaveStatus('conflict')
    }
  }

  return {
    state, open, setOpen, text, textarea, saveStatus, reviewStatus,
    editText, review, resolveConflict,
    retryDraft: () => { if (pending.current) void flushDraft(); else refresh() },
    onBlur: () => { if (pending.current) void flushDraft(); else refresh() },
    startComposition: () => { composing.current = true; stopTimer() },
    finishComposition: (value: string) => { composing.current = false; editText(value) },
    changeOpenPreference: async (checked: boolean) => {
      const result = await saveAnswerOpenPreference(checked)
      if (result.status !== 'failed') showConfirmed(result.state)
      else setSaveStatus('failed')
    },
  }
}
