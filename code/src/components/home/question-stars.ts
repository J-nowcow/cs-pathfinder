import { type AnswerTurn } from './useLocalHomeAnswer'
import { type DeviceStudyModel, isDeviceStudyModel } from './home-dialog-context'
import { acceptedApplication, type StudyApplication } from './applied-study'

export const questionStarsHref = '/learn/progress#saved-questions'
export const latestQuestionStarHref = '/learn/progress#recent-question-star'
export const questionStarTitleLimit = 80
export const questionStarNoteLimit = 160
const databaseName = 'starskein-private-question-stars-v1'
const storeName = 'answers'
export const questionDraftEvent = 'starskein:question-draft'
const changeEvent = 'starskein:question-stars-changed'

type Source = { title: string; url: string }
type Calculation = { summary: string; detail: string; example?: boolean; fromInput?: boolean }
export type QuestionSnapshot = {
  question: string
  answer: string
  sources: Source[]
  calculation?: Calculation
  supplied: boolean
  fromCatalog?: true
  model?: DeviceStudyModel
  application?: StudyApplication
}
export type QuestionStar = QuestionSnapshot & {
  key: string
  savedAt: number
  title: string
  note: string
  exercise?: { version: 1; lesson: string; level: 2 | 3 }
}

function onlyAsksForContext(answer: string) {
  const sentences = answer.match(/[^.!?。！？\n]+[.!?。！？]*/gu) ?? []
  const asks = /(?:알려|말씀해|말해|적어|보여)\s*주(?:세요|시겠어요|실 수 있나요)|(?:어떤|어느|무슨).{0,42}(?:말씀하시는|의미하는|뜻하는)\s*(?:건가요|것인가요|지)/u
  const needsContext = /(?:뜻|의미|맥락|정보|단서).{0,26}(?:여러|모호|필요|부족)|(?:구체|정확).{0,18}(?:알기|판단하기|설명하기).{0,12}어렵/u
  return sentences.length <= 3 && sentences.some(sentence => asks.test(sentence))
    && sentences.every(sentence => asks.test(sentence) || needsContext.test(sentence))
}

export function questionSnapshot(turn: AnswerTurn): QuestionSnapshot | undefined {
  const evidence = turn.evidence
  const calculation = evidence?.calculation?.summary.trim() ? evidence.calculation : undefined
  const answer = turn.status === 'done' && turn.answer.trim() ? turn.answer : ''
  if (turn.clarification || (!calculation && onlyAsksForContext(answer)) || (
    turn.status === 'done' ? !answer && !calculation
      : turn.status !== 'check-only' || !calculation
  )) return
  return {
    question: turn.question,
    answer,
    sources: evidence?.sources.map(({ title, url }) => ({ title, url })).filter(source => safeQuestionSource(source.url)) ?? [],
    calculation: calculation && {
      summary: calculation.summary, detail: calculation.detail, example: calculation.example,
      ...(calculation.fromInput ? { fromInput: true } : {}),
    },
    supplied: evidence?.supplied === true,
    ...(answer && turn.model ? { model: turn.model } : {}),
  }
}

export function safeQuestionSource(href: string) {
  if (/^\/(?:q|learn|glossary|orbit\/learn)(?:[\/#]|$)/.test(href) && !/[\\\s]/.test(href)) return true
  if (!href.startsWith('https://')) return false
  try {
    const url = new URL(href)
    return !url.username && !url.password && url.hostname.includes('.') && !/[\\\s]/.test(href)
  } catch { return false }
}

export function usesLocalQuestionStars() {
  return location.protocol === 'http:' && location.hostname === '127.0.0.1'
}

export async function questionStarsEnabled(signal: AbortSignal) {
  if (!usesLocalQuestionStars()) return false
  try {
    const response = await fetch('/__starskein_local_answer', { cache: 'no-store', credentials: 'omit', signal })
    return response.ok && response.headers.get('content-type')?.startsWith('application/json')
      && (await response.json()).enabled === true
  } catch { return false }
}

async function useStore<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const database = await new Promise<IDBDatabase | undefined>((resolve, reject) => {
    const open = indexedDB.open(databaseName, 1)
    let missing = false
    open.onupgradeneeded = () => {
      if (mode === 'readonly') {
        // A list or badge check should leave a fresh profile's storage untouched.
        missing = true
        open.transaction?.abort()
      } else {
        open.result.createObjectStore(storeName, { keyPath: 'key' })
      }
    }
    open.onsuccess = () => resolve(open.result)
    open.onerror = () => {
      if (missing && open.error?.name === 'AbortError') resolve(undefined)
      else reject(open.error)
    }
  })
  if (!database) return
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const transaction = database.transaction(storeName, mode)
      const read = operation(transaction.objectStore(storeName))
      transaction.oncomplete = () => resolve(read?.result)
      transaction.onabort = () => reject(transaction.error)
    })
  } finally { database.close() }
}

function isQuestionStar(record: unknown): record is QuestionStar {
  if (!record || typeof record !== 'object') return false
  const star = record as Partial<QuestionStar>
  return typeof star.key === 'string' && typeof star.question === 'string'
    && typeof star.answer === 'string' && typeof star.title === 'string' && typeof star.note === 'string'
    && typeof star.savedAt === 'number' && Number.isFinite(star.savedAt) && Math.abs(star.savedAt) <= 8.64e15
    && typeof star.supplied === 'boolean' && (star.model === undefined || isDeviceStudyModel(star.model)) && Array.isArray(star.sources)
    && star.sources.every(source => source && typeof source.title === 'string' && typeof source.url === 'string' && safeQuestionSource(source.url))
    && (!star.calculation || typeof star.calculation.summary === 'string' && typeof star.calculation.detail === 'string')
}

export async function listQuestionStars() {
  const records = await useStore('readonly', store => store.getAll())
  return (records ?? []).filter(isQuestionStar)
    .map(star => star.application ? { ...star, application: applicationFor(star) } : star)
    .sort((a, b) => b.savedAt - a.savedAt)
}

export async function hasQuestionStars() {
  return (await useStore('readonly', store => store.count()) ?? 0) > 0
}

function applicationFor(snapshot: QuestionSnapshot) {
  return acceptedApplication(snapshot.application, snapshot.question, snapshot.answer || snapshot.calculation?.detail || '')
}

export async function saveQuestionStar(snapshot: QuestionSnapshot, title: string, note: string) {
  if (title.length > questionStarTitleLimit || note.length > questionStarNoteLimit) throw new Error('Question star text too long')
  const application = snapshot.application && applicationFor(snapshot)
  if (snapshot.application && !application) throw new Error('Question application failed validation')
  const bytes = new TextEncoder().encode(JSON.stringify([snapshot.question, snapshot.answer, snapshot.calculation]))
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  const key = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
  let outcome: 'saved' | 'existing' = 'existing'
  let changed = false
  await useStore('readwrite', store => {
    const existing = store.get(key)
    existing.onsuccess = () => {
      const star = existing.result
      if (!star) {
        store.add({ ...snapshot, title: title.trim(), note: note.trim(), key, savedAt: Date.now() })
        outcome = 'saved'
        changed = true
      } else if (application && isQuestionStar(star) && !applicationFor(star)) {
        store.put({ ...star, application })
        outcome = 'saved'
        changed = true
      }
    }
  })
  if (changed) broadcastChange()
  return outcome
}

export async function saveQuestionExercise(key: string, lesson: string, level: 2 | 3) {
  let saved = false
  await useStore('readwrite', store => {
    const read = store.get(key)
    read.onsuccess = () => {
      const star: unknown = read.result
      if (!isQuestionStar(star)) return
      saved = true
      const current = star.exercise
      if (current?.version === 1 && current.lesson === lesson && (current.level === 3 || current.level === level)) return
      store.put({ ...star, exercise: { version: 1, lesson, level } })
    }
  })
  if (saved) broadcastChange()
  return saved
}

export async function removeQuestionStar(key: string) {
  await useStore('readwrite', store => store.delete(key))
  broadcastChange()
}

function broadcastChange() {
  window.dispatchEvent(new Event(changeEvent))
  try {
    const channel = new BroadcastChannel(changeEvent)
    channel.postMessage(null)
    channel.close()
  } catch { /* Other tabs also refresh on focus. */ }
}

export function watchQuestionStars(refresh: () => void) {
  let channel: BroadcastChannel | undefined
  try {
    channel = new BroadcastChannel(changeEvent)
    channel.onmessage = refresh
  } catch { /* Browser focus remains a fallback. */ }
  window.addEventListener(changeEvent, refresh)
  window.addEventListener('focus', refresh)
  window.addEventListener('pageshow', refresh)
  return () => {
    channel?.close()
    window.removeEventListener(changeEvent, refresh)
    window.removeEventListener('focus', refresh)
    window.removeEventListener('pageshow', refresh)
  }
}

// A deliberate edit uses one draft in the current tab's memory during navigation.
let pendingDraft: { question: string; expires: number } | undefined
export function stageQuestionDraft(question: string) {
  pendingDraft = { question, expires: Date.now() + 10_000 }
}
export function takeQuestionDraft() {
  const draft = pendingDraft
  pendingDraft = undefined
  return draft && draft.expires > Date.now() ? draft.question : undefined
}
