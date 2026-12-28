'use client'

import { useEffect, useRef, useState } from 'react'
import { type DeviceStudyModel, isDeviceStudyModel, mayUsePriorAnswer, maxPreviousExample, refersToNumberedExample, refersToPreviousExample, selectPreviousExample } from './home-dialog-context'

const endpoint = '/__starskein_local_answer'

type AnswerStatus = 'waiting' | 'queued' | 'loading-model' | 'writing' | 'done' | 'stopped' | 'timeout' | 'queue-timeout' | 'unavailable' | 'busy' | 'no-answer' | 'incomplete' | 'check-only'
type Source = { id: string; title: string; url: string; summary: string; fact?: string }
type Calculation = { summary: string; detail: string; primary: boolean; example?: boolean; fromInput?: boolean }
type Evidence = { sources: Source[]; calculation?: Calculation; supplied?: boolean }
type AnswerRequest = { question: string; history: { question: string; answer?: string }[]; example?: string }
export type AnswerTurn = { question: string; answer: string; status: AnswerStatus; evidence?: Evidence; clarification?: boolean; model?: DeviceStudyModel; input?: AnswerRequest }

export function isAnswerBusy(status: AnswerStatus | undefined) {
  return status === 'waiting' || status === 'queued' || status === 'loading-model' || status === 'writing'
}

function isSource(value: unknown): value is Source {
  return !!value && typeof value === 'object'
    && 'id' in value && typeof value.id === 'string'
    && 'title' in value && typeof value.title === 'string'
    && 'summary' in value && typeof value.summary === 'string'
    && (!('fact' in value) || typeof value.fact === 'string')
    && 'url' in value && typeof value.url === 'string'
    && /^(?:https:\/\/(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(?:[/?#]|$)|\/(?:q|learn|glossary)(?:[\/#]|$))/i.test(value.url)
}

function isCalculation(value: unknown): value is Calculation {
  return !!value && typeof value === 'object'
    && 'summary' in value && typeof value.summary === 'string'
    && 'detail' in value && typeof value.detail === 'string'
    && 'primary' in value && typeof value.primary === 'boolean'
    && (!('example' in value) || typeof value.example === 'boolean')
    && (!('fromInput' in value) || typeof value.fromInput === 'boolean')
}

function isFinished(turn: AnswerTurn) {
  return turn.status === 'done' || turn.status === 'check-only'
}

async function receive(response: Response, update: (type: string, value?: string) => void, addEvidence: (evidence: Evidence) => void,
  setAnswerModel: (model: DeviceStudyModel) => void) {
  if (response.status === 429) return update('busy')
  if (response.status === 408) return update('timeout')
  if (!response.ok || !response.body || !response.headers.get('content-type')?.startsWith('application/x-ndjson')) {
    return update('unavailable')
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      let end: number
      while ((end = buffer.indexOf('\n')) >= 0) {
        const event = JSON.parse(buffer.slice(0, end))
        buffer = buffer.slice(end + 1)
        if (event.type === 'model' && isDeviceStudyModel(event.value)) setAnswerModel(event.value)
        if ((event.type === 'text' || event.type === 'replace' || event.type === 'clarification') && typeof event.value === 'string') {
          update(event.type, event.value)
        }
        if (event.type === 'evidence' && Array.isArray(event.sources)) {
          addEvidence({
            sources: event.sources.filter(isSource),
            supplied: event.supplied === true,
            calculation: isCalculation(event.calculation) ? event.calculation : undefined,
          })
        }
        if (event.type === 'done') return update(event.type)
        if (event.type === 'loading-model') update('loading-model')
        if (event.type === 'queued' || event.type === 'started') update(event.type === 'queued' ? 'queued' : 'waiting')
        if (event.type === 'error') {
          return update(event.code === 'timeout' || event.code === 'queue-timeout' || event.code === 'no-answer' || event.code === 'incomplete' || event.code === 'check-only' ? event.code : 'unavailable')
        }
      }
    }
    update('unavailable')
  } finally {
    await reader.cancel().catch(() => {})
  }
}

export function useLocalHomeAnswer() {
  const [available, setAvailable] = useState<boolean | null>(null)
  const [model, setModel] = useState<DeviceStudyModel>()
  const enabled = available === true
  const [previous, setPrevious] = useState<AnswerTurn[]>([])
  const [current, setCurrent] = useState<AnswerTurn | null>(null)
  const request = useRef<AbortController | null>(null)

  useEffect(() => {
    if (location.protocol !== 'http:' || location.hostname !== '127.0.0.1') {
      setAvailable(false)
      return
    }
    const probe = new AbortController()
    const timer = window.setTimeout(() => probe.abort(), 1_500)
    void fetch(endpoint, { cache: 'no-store', credentials: 'omit', signal: probe.signal })
      .then(async response => {
        const local = response.ok && response.headers.get('content-type')?.startsWith('application/json')
          ? await response.json() : undefined
        if (local?.enabled === true && isDeviceStudyModel(local.model)) setModel(local.model)
        setAvailable(local?.enabled === true)
      }).catch(() => setAvailable(false))
      .finally(() => window.clearTimeout(timer))
    return () => {
      window.clearTimeout(timer)
      probe.abort()
      request.current?.abort()
    }
  }, [])

  function abort() {
    const active = request.current
    request.current = null
    active?.abort()
    return Boolean(active)
  }

  useEffect(() => {
    const leave = () => {
      if (abort()) setCurrent(turn => turn && { ...turn, status: 'stopped' })
    }
    window.addEventListener('pagehide', leave)
    return () => window.removeEventListener('pagehide', leave)
  }, [])

  async function ask(question: string, retry = false) {
    if (!enabled || request.current) return
    const history = !retry && current && isFinished(current) ? [...previous, current].slice(-2) : previous
    const recent = history.at(-1)
    const completed = mayUsePriorAnswer(question) && (retry || current?.status === 'done') && recent?.status === 'done' && !recent.clarification
      ? recent.answer : undefined
    const pointsToExample = refersToPreviousExample(question)
    const example = completed && pointsToExample ? selectPreviousExample(completed, question) : undefined
    const priorAnswer = completed && !example && !refersToNumberedExample(question) && Array.from(completed).length <= maxPreviousExample ? completed : undefined
    const active = new AbortController()
    const input = {
      question,
      history: history.map(turn => ({
        question: turn.question,
        ...(turn === recent && priorAnswer ? { answer: priorAnswer } : {}),
      })),
      ...(example ? { example } : {}),
    }
    request.current = active
    setPrevious(history)
    setCurrent({ question, answer: '', status: 'waiting', model, input })
    function onEvent(type: string, value?: string) {
      if (request.current !== active) return
      setCurrent(turn => {
        if (!turn) return turn
        if (type === 'clarification') return { ...turn, status: 'writing', answer: value ?? '', clarification: true }
        if (type === 'text' || type === 'replace') {
          return { ...turn, status: 'writing', answer: type === 'text' ? turn.answer + (value ?? '') : value ?? '' }
        }
        const status = type as AnswerStatus
        if (status === 'done' && !turn.answer.trim() && !turn.evidence?.calculation) return { ...turn, status: 'no-answer' }
        if (status === 'unavailable' && turn.answer) return { ...turn, status: 'incomplete' }
        return { ...turn, status }
      })
    }
    try {
      const response = await fetch(endpoint, {
        method: 'POST', credentials: 'omit', cache: 'no-store', signal: active.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      })
      await receive(response, onEvent, evidence => {
        if (request.current === active) setCurrent(turn => turn && { ...turn, evidence })
      }, actualModel => {
        if (request.current === active) setCurrent(turn => turn && { ...turn, model: actualModel })
      })
    } catch {
      if (!active.signal.aborted) onEvent('unavailable')
    } finally {
      if (request.current === active) request.current = null
    }
  }

  function stop() {
    if (abort()) setCurrent(turn => turn && { ...turn, status: 'stopped' })
  }

  function clear() {
    abort()
    setPrevious([])
    setCurrent(null)
  }

  const busy = isAnswerBusy(current?.status)
  return { enabled, checking: available === null, model, previous, current, ask, stop, clear, busy }
}
