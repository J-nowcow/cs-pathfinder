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

type SaveStatus = 'saved' | 'saving' | 'failed' | 'outdated' | 'conflict' | 'recovered'
type PendingDraft = { text: string; id: string; compositionBase?: DraftBase }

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

function rememberPendingDraft(key: string, draft: PendingDraft) {
  try {
    window.sessionStorage.setItem(key, JSON.stringify(draft))
  } catch {
    // Storage may be blocked. The current page still holds the editor buffer.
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
  const [isComposing, setIsComposing] = useState(false)
  const textarea = useRef<HTMLTextAreaElement>(null)
  const composition = useRef<{
    initialText: string; draft: PendingDraft | null; allowRecovery: boolean
  } | null>(null)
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
      if (!recovered.current) restoreDraftAfterReload(latest)
      const active = composition.current
      if (active && base.current.draft && !latest.drafts[nodeId]) {
        clearPendingDraft(recoveryKey, active.draft)
        active.allowRecovery = false
      }
      // A background tab must not change the controlled value or move the caret.
      if (!pending.current && !composition.current && document.activeElement !== textarea.current) {
        base.current = draftBase(latest, nodeId)
        setText(base.current.draft?.text ?? '')
        setSaveStatus('saved')
      }
    } catch {
      if (!pending.current && !inFlight.current) setSaveStatus('unreadable')
    }
  }

  function restoreDraftAfterReload(latest: ReturnType<typeof emptyAnswerPractice>) {
    recovered.current = true
    const draft = readPendingDraft(recoveryKey)
    if (!draft) return
    const current = draftBase(latest, nodeId)
    const original = draft.compositionBase
    const navigation = (window as Window & {
      navigation?: { activation?: { navigationType: string } | null }
    }).navigation
    const reloading = navigation?.activation?.navigationType === 'reload' ||
      performance.getEntriesByType('navigation')
        .some((entry) => (entry as PerformanceNavigationTiming).type === 'reload')
    if ((original && (!reloading || original.draft?.updatedAt !== current.draft?.updatedAt ||
        original.draft?.text !== current.draft?.text || original.deletion !== current.deletion ||
        original.epoch !== current.epoch || (original.hadRecords && !current.hadRecords))) ||
        draft.text === (current.draft?.text ?? '')) {
      clearPendingDraft(recoveryKey, draft)
      return
    }
    base.current = current
    pending.current = draft
    conflicted.current = true
    setText(draft.text)
    setOpen(true)
    setSaveStatus('recovered')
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
    if (composition.current || conflicted.current) return Promise.resolve(false)
    if (inFlight.current) return inFlight.current.then((saved) => saved && flushDraft())
    const change = pending.current
    if (!change) return Promise.resolve(true)
    setSaveStatus('saving')
    const write = saveAnswerDraft(nodeId, change.text, base.current).then((result) => {
      inFlight.current = null
      if ('state' in result) showConfirmed(result.state)
      if (result.status !== 'saved') {
        conflicted.current = result.status === 'conflict'
        setSaveStatus(result.status)
        return false
      }
      base.current = draftBase(result.state, nodeId)
      clearPendingDraft(recoveryKey, change)
      const active = composition.current?.draft
      if (active && readPendingDraft(recoveryKey)?.id === active.id) {
        active.compositionBase = base.current
        rememberPendingDraft(recoveryKey, active)
      }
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
    const unsubscribe = observeAnswerPractice(refresh)
    const flush = () => { void flushDraft() }
    const hidden = () => { if (document.hidden) flush() }
    const shown = (event: PageTransitionEvent) => {
      const active = composition.current
      if (!event.persisted || !active) return
      restoreBeforeComposition()
      setText(active.initialText)
      setIsComposing(false)
      flush()
    }
    window.addEventListener('pagehide', flush)
    window.addEventListener('pageshow', shown)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      unsubscribe()
      window.removeEventListener('pagehide', flush)
      window.removeEventListener('pageshow', shown)
      document.removeEventListener('visibilitychange', hidden)
      // A client-side navigation away from this editor abandons unfinished composition.
      restoreBeforeComposition()
      flush()
    }
    // The question id keys the editor. All pending writes belong to this instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodeId])

  function editText(value: string, deferred = true) {
    setText(value)
    stopTimer()
    const active = composition.current
    if (active) {
      if (value === active.initialText) restoreEarlierBuffer(active.draft)
      else if (active.allowRecovery) {
        active.draft = { text: value, id: crypto.randomUUID(), compositionBase: base.current }
        rememberPendingDraft(recoveryKey, active.draft)
      }
      return
    }
    const change = { text: value, id: crypto.randomUUID() }
    pending.current = change
    rememberPendingDraft(recoveryKey, change)
    if (conflicted.current) return
    setSaveStatus('saving')
    if (deferred) timer.current = setTimeout(() => { void flushDraft() }, 300)
    else void flushDraft()
  }

  function restoreEarlierBuffer(draft: PendingDraft | null) {
    if (!draft || readPendingDraft(recoveryKey)?.id !== draft.id) return
    if (pending.current) rememberPendingDraft(recoveryKey, pending.current)
    else clearPendingDraft(recoveryKey, draft)
  }

  function restoreBeforeComposition() {
    restoreEarlierBuffer(composition.current?.draft ?? null)
    composition.current = null
  }

  function startComposition() {
    if (composition.current) return
    composition.current = { initialText: textarea.current?.value ?? text, draft: null, allowRecovery: true }
    setIsComposing(true)
    stopTimer()
  }

  function finishComposition(value: string) {
    const active = composition.current
    if (!active) return
    composition.current = null
    setIsComposing(false)
    if (value === active.initialText) {
      restoreEarlierBuffer(active.draft)
      setText(value)
      void flushDraft()
    } else {
      editText(value)
    }
  }

  function discardDraft() {
    restoreBeforeComposition()
    setIsComposing(false)
    editText('', false)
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
      if ('state' in result) showConfirmed(result.state)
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
      if (keepInput) {
        const draft = pending.current
        if (draft?.compositionBase) {
          pending.current = { id: draft.id, text: draft.text }
          rememberPendingDraft(recoveryKey, pending.current)
        }
        void flushDraft()
      } else {
        restoreBeforeComposition()
        setIsComposing(false)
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
    state, open, setOpen, text, textarea, saveStatus, reviewStatus, isComposing,
    editText, review, resolveConflict, discardDraft, startComposition, finishComposition,
    retryDraft: () => { if (pending.current) void flushDraft(); else refresh() },
    onBlur: () => { if (pending.current) void flushDraft(); else refresh() },
    changeOpenPreference: async (checked: boolean) => {
      const result = await saveAnswerOpenPreference(checked)
      if ('state' in result) showConfirmed(result.state)
      else setSaveStatus('failed')
    },
  }
}
