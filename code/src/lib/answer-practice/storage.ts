import { kstToday } from '@/lib/daily/date'
import { shiftDay } from '@/lib/streak/storage'
import { openAnswerRevision, readAnswerRevision, writeAnswerRevision } from './revision'

export const ANSWER_PRACTICE_STORAGE_KEY = 'csqt.answer-practice.v2'
export const LEGACY_ANSWER_PRACTICE_STORAGE_KEY = 'csqt.answer-practice.v1'
export const ANSWER_PRACTICE_CHANGED = 'csqt-answer-practice-changed'
export const MAX_ANSWER_LENGTH = 6000
export const MAX_ANSWER_DRAFTS = 100
export const MAX_ANSWER_REVIEWS = 500
export const MAX_PRACTICE_DAYS = 400
export const MAX_PRACTICE_PER_DAY = 200

export type AnswerReviewStatus = 'needs-review' | 'understood'
export type AnswerDraft = {
  text: string
  updatedAt: string
}
export type AnswerReview = {
  status: AnswerReviewStatus
  reviewedAt: string
  nextReviewOn: string
  reviewCount: number
  successStreak: number
}
export type AnswerPracticeState = {
  alwaysOpen: boolean
  drafts: Record<string, AnswerDraft>
  reviews: Record<string, AnswerReview>
  practiceDays: Record<string, string[]>
  draftDeletions?: Record<string, string>
  draftDeletionEpoch?: string
}

const DATE_SHAPE = /^\d{4}-\d{2}-\d{2}$/

export function emptyAnswerPractice(): AnswerPracticeState {
  return { alwaysOpen: false, drafts: {}, reviews: {}, practiceDays: {} }
}

function validNodeId(nodeId: string): boolean {
  return nodeId.length > 0 && nodeId.length <= 200
}

function validDay(day: string): boolean {
  if (!DATE_SHAPE.test(day)) return false
  const parsed = new Date(`${day}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === day
}

function readDrafts(raw: unknown): Record<string, AnswerDraft> {
  if (typeof raw !== 'object' || !raw) return {}
  const drafts: Record<string, AnswerDraft> = {}
  for (const [nodeId, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!validNodeId(nodeId) || typeof value !== 'object' || !value) continue
    const draft = value as Record<string, unknown>
    if (typeof draft.text !== 'string' || typeof draft.updatedAt !== 'string') continue
    drafts[nodeId] = { text: draft.text.slice(0, MAX_ANSWER_LENGTH), updatedAt: draft.updatedAt }
  }
  return Object.fromEntries(
    Object.entries(drafts)
      .sort(([, a], [, b]) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, MAX_ANSWER_DRAFTS),
  )
}

function readReviews(raw: unknown): Record<string, AnswerReview> {
  if (typeof raw !== 'object' || !raw) return {}
  const reviews: Record<string, AnswerReview> = {}
  for (const [nodeId, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!validNodeId(nodeId) || typeof value !== 'object' || !value) continue
    const review = value as Record<string, unknown>
    if (review.status !== 'needs-review' && review.status !== 'understood') continue
    if (typeof review.reviewedAt !== 'string' || !reviewDay(review.reviewedAt)) continue
    if (!validDay(String(review.nextReviewOn))) continue
    if (!Number.isInteger(review.reviewCount) || Number(review.reviewCount) < 1) continue
    if (!Number.isInteger(review.successStreak) || Number(review.successStreak) < 0) continue
    reviews[nodeId] = {
      status: review.status,
      reviewedAt: review.reviewedAt,
      nextReviewOn: String(review.nextReviewOn),
      reviewCount: Number(review.reviewCount),
      successStreak: Number(review.successStreak),
    }
  }
  return trimReviews(reviews)
}

function readPracticeDays(raw: unknown): Record<string, string[]> {
  if (typeof raw !== 'object' || !raw) return {}
  const days: Record<string, string[]> = {}
  for (const [day, rawIds] of Object.entries(raw as Record<string, unknown>)) {
    if (!validDay(day) || !Array.isArray(rawIds)) continue
    const ids = [
      ...new Set(rawIds.filter((id): id is string => typeof id === 'string' && validNodeId(id))),
    ]
    if (ids.length > 0) days[day] = ids.slice(0, MAX_PRACTICE_PER_DAY)
  }
  return trimPracticeDays(days)
}

function trimReviews(reviews: Record<string, AnswerReview>): Record<string, AnswerReview> {
  return Object.fromEntries(
    Object.entries(reviews)
      .sort(([, a], [, b]) =>
        Number(b.status === 'needs-review') - Number(a.status === 'needs-review')
        || b.reviewedAt.localeCompare(a.reviewedAt),
      )
      .slice(0, MAX_ANSWER_REVIEWS),
  )
}

function trimPracticeDays(days: Record<string, string[]>): Record<string, string[]> {
  return Object.fromEntries(
    Object.entries(days).sort(([a], [b]) => b.localeCompare(a)).slice(0, MAX_PRACTICE_DAYS),
  )
}

function reviewDay(reviewedAt: string): string | null {
  const instant = new Date(reviewedAt)
  if (Number.isNaN(instant.getTime())) return null
  return kstToday(instant)
}

function recordPracticeDay(
  practiceDays: Record<string, string[]>,
  day: string,
  nodeId: string,
): Record<string, string[]> {
  const ids = practiceDays[day] ?? []
  if (ids.includes(nodeId)) return practiceDays
  return trimPracticeDays({ ...practiceDays, [day]: [...ids, nodeId] })
}

function migrateVersionOne(parsed: Record<string, unknown>): AnswerPracticeState {
  const drafts = readDrafts(parsed.drafts)
  const reviews: Record<string, AnswerReview> = {}
  let practiceDays: Record<string, string[]> = {}
  if (typeof parsed.drafts === 'object' && parsed.drafts) {
    for (const [nodeId, value] of Object.entries(parsed.drafts as Record<string, unknown>)) {
      if (!drafts[nodeId] || typeof value !== 'object' || !value) continue
      const old = value as Record<string, unknown>
      if (old.reviewStatus !== 'needs-review' && old.reviewStatus !== 'understood') continue
      if (typeof old.reviewedAt !== 'string') continue
      const day = reviewDay(old.reviewedAt)
      if (!day) continue
      const understood = old.reviewStatus === 'understood'
      reviews[nodeId] = {
        status: old.reviewStatus,
        reviewedAt: old.reviewedAt,
        nextReviewOn: shiftDay(day, understood ? 7 : 1),
        reviewCount: 1,
        successStreak: understood ? 1 : 0,
      }
      practiceDays = recordPracticeDay(practiceDays, day, nodeId)
    }
  }
  return {
    alwaysOpen: parsed.alwaysOpen === true,
    drafts,
    reviews: trimReviews(reviews),
    practiceDays,
  }
}

/** localStorage는 사용자가 고칠 수 있으므로 유효한 값만 살려 읽는다. */
export function deserializeAnswerPractice(raw: string | null): AnswerPracticeState {
  if (!raw) return emptyAnswerPractice()
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    if (parsed.version === 1) return migrateVersionOne(parsed)
    if (parsed.version !== 2) return emptyAnswerPractice()
    return {
      alwaysOpen: parsed.alwaysOpen === true,
      drafts: readDrafts(parsed.drafts),
      reviews: readReviews(parsed.reviews),
      practiceDays: readPracticeDays(parsed.practiceDays),
      ...(parsed.draftDeletions && typeof parsed.draftDeletions === 'object' ? {
        draftDeletions: Object.fromEntries(Object.entries(parsed.draftDeletions)
          .filter((entry): entry is [string, string] => validNodeId(entry[0]) && typeof entry[1] === 'string')
          .slice(-MAX_ANSWER_REVIEWS)),
      } : {}),
      ...(typeof parsed.draftDeletionEpoch === 'string' ? { draftDeletionEpoch: parsed.draftDeletionEpoch } : {}),
    }
  } catch {
    return emptyAnswerPractice()
  }
}

export function serializeAnswerPractice(state: AnswerPracticeState, writeRevision?: string): string {
  return JSON.stringify({ version: 2, ...state, writeRevision })
}

/** 최근 초안만 남긴다. 빈 답은 삭제로 취급하되 복습 일정은 유지한다. */
export function updateAnswerDraft(
  state: AnswerPracticeState,
  nodeId: string,
  text: string,
  updatedAt: string,
): AnswerPracticeState {
  if (!validNodeId(nodeId)) return state
  const drafts = { ...state.drafts }
  const trimmed = text.slice(0, MAX_ANSWER_LENGTH)
  if (trimmed.trim()) drafts[nodeId] = { text: trimmed, updatedAt }
  else delete drafts[nodeId]

  return { ...state, drafts: readDrafts(drafts) }
}

/** 모범답안과 비교한 자기 점검으로 다음 복습일과 학습일을 함께 남긴다. */
export function markAnswerReview(
  state: AnswerPracticeState,
  nodeId: string,
  status: AnswerReviewStatus,
  reviewedAt: string,
): AnswerPracticeState {
  if (!state.drafts[nodeId]) return state
  const day = reviewDay(reviewedAt)
  if (!day) return state
  const previous = state.reviews[nodeId]
  const successStreak = status === 'understood' ? (previous?.successStreak ?? 0) + 1 : 0
  const interval = status === 'needs-review' ? 1 : successStreak === 1 ? 7 : successStreak === 2 ? 30 : 90
  const reviews = trimReviews({
    ...state.reviews,
    [nodeId]: {
      status,
      reviewedAt,
      nextReviewOn: shiftDay(day, interval),
      reviewCount: (previous?.reviewCount ?? 0) + 1,
      successStreak,
    },
  })
  return {
    ...state,
    reviews,
    practiceDays: recordPracticeDay(state.practiceDays, day, nodeId),
  }
}

function readAnswerRaw(): string | null {
  const storage = window.localStorage
  return storage.getItem(ANSWER_PRACTICE_STORAGE_KEY) ?? storage.getItem(LEGACY_ANSWER_PRACTICE_STORAGE_KEY)
}

function readAnswerSnapshot(): { state: AnswerPracticeState; revision?: string; raw: string | null } {
  const raw = readAnswerRaw()
  if (raw === null) return { state: emptyAnswerPractice(), raw }
  const parsed = JSON.parse(raw)
  if (!parsed || (parsed.version !== 1 && parsed.version !== 2) ||
      ['drafts', 'reviews', 'practiceDays', 'draftDeletions'].some((field) => {
        const value = parsed[field]
        return field in parsed && (!value || typeof value !== 'object' || Array.isArray(value))
      })) throw new Error('Unreadable answer practice')
  const revision = typeof parsed.writeRevision === 'string' ? parsed.writeRevision : undefined
  return { state: deserializeAnswerPractice(raw), revision, raw }
}

export function readAnswerPractice(): AnswerPracticeState {
  return readAnswerSnapshot().state
}

export function loadAnswerPractice(): AnswerPracticeState {
  try {
    return readAnswerPractice()
  } catch {
    return emptyAnswerPractice()
  }
}

export function observeAnswerPractice(refresh: () => void): () => void {
  const storage = (event: StorageEvent) => {
    if (event.key === null || event.key === ANSWER_PRACTICE_STORAGE_KEY ||
      event.key === LEGACY_ANSWER_PRACTICE_STORAGE_KEY) refresh()
  }
  const visible = () => { if (!document.hidden) refresh() }
  window.addEventListener('storage', storage)
  window.addEventListener(ANSWER_PRACTICE_CHANGED, refresh)
  window.addEventListener('focus', refresh)
  window.addEventListener('pageshow', refresh)
  document.addEventListener('visibilitychange', visible)
  return () => {
    window.removeEventListener('storage', storage)
    window.removeEventListener(ANSWER_PRACTICE_CHANGED, refresh)
    window.removeEventListener('focus', refresh)
    window.removeEventListener('pageshow', refresh)
    document.removeEventListener('visibilitychange', visible)
  }
}

export type AnswerEditResult =
  | { status: 'saved' | 'conflict'; state: AnswerPracticeState }
  | { status: 'failed' | 'outdated' }

async function editAnswerPractice(
  edit: (latest: AnswerPracticeState) => AnswerPracticeState | null,
  hadRecords = false,
): Promise<AnswerEditResult> {
  try {
    const result = await navigator.locks.request(ANSWER_PRACTICE_STORAGE_KEY, async (): Promise<AnswerEditResult> => {
      const database = await openAnswerRevision()
      try {
        const expected = await readAnswerRevision(database)
        const { state: latest, revision, raw } = readAnswerSnapshot()
        // A Web Lock does not invalidate another renderer's localStorage cache.
        if (revision !== expected || (hadRecords && raw === null)) return { status: 'outdated' }
        const next = edit(latest)
        if (!next) return { status: 'conflict', state: latest }
        if (next === latest) return { status: 'saved', state: latest }
        const writeRevision = crypto.randomUUID()
        const snapshot = serializeAnswerPractice(next, writeRevision)
        // Reserve durably first. An interruption between stores blocks newer writes.
        await writeAnswerRevision(database, writeRevision)
        try {
          // A browser data reset does not have to take the app's lock.
          if (readAnswerRaw() === raw) {
            window.localStorage.setItem(ANSWER_PRACTICE_STORAGE_KEY, snapshot)
            return { status: 'saved', state: next }
          }
        } catch (error) {
          await writeAnswerRevision(database, expected)
          throw error
        }
        await writeAnswerRevision(database, expected)
        return { status: 'outdated' }
      } finally {
        database.close()
      }
    })
    if (result.status === 'saved') window.dispatchEvent(new Event(ANSWER_PRACTICE_CHANGED))
    return result
  } catch {
    return { status: 'failed' }
  }
}

export type DraftBase = {
  draft?: AnswerDraft; deletion?: string; epoch?: string; hadRecords?: boolean
}

export function draftBase(state: AnswerPracticeState, nodeId: string): DraftBase {
  return {
    draft: state.drafts[nodeId],
    deletion: state.draftDeletions?.[nodeId],
    epoch: state.draftDeletionEpoch,
    hadRecords: Boolean(Object.keys(state.drafts).length || Object.keys(state.reviews).length),
  }
}

export function saveAnswerDraft(nodeId: string, text: string, base: DraftBase): Promise<AnswerEditResult> {
  return editAnswerPractice((latest) => {
    const current = draftBase(latest, nodeId)
    if (current.draft?.text !== base.draft?.text || current.draft?.updatedAt !== base.draft?.updatedAt ||
        (!current.draft && (current.deletion !== base.deletion || current.epoch !== base.epoch))) return null
    const trimmed = text.slice(0, MAX_ANSWER_LENGTH)
    if (trimmed === current.draft?.text || (!trimmed.trim() && !current.draft)) return latest
    const next = updateAnswerDraft(latest, nodeId, trimmed, new Date().toISOString())
    // Remember an explicit deletion even when a stale tab originally saw no draft.
    if (!trimmed.trim()) {
      const deletions = Object.entries(latest.draftDeletions ?? {}).filter(([id]) => id !== nodeId)
      deletions.push([nodeId, crypto.randomUUID()])
      next.draftDeletions = Object.fromEntries(deletions.slice(-MAX_ANSWER_REVIEWS))
      if (deletions.length > MAX_ANSWER_REVIEWS) next.draftDeletionEpoch = crypto.randomUUID()
    }
    return next
  }, base.hadRecords)
}

export function saveAnswerReview(
  nodeId: string, status: AnswerReviewStatus, base: AnswerReview | undefined,
): Promise<AnswerEditResult> {
  return editAnswerPractice((latest) => {
    const current = latest.reviews[nodeId]
    if (!latest.drafts[nodeId] || current?.reviewedAt !== base?.reviewedAt ||
        current?.reviewCount !== base?.reviewCount || current?.status !== base?.status) return null
    return markAnswerReview(latest, nodeId, status, new Date().toISOString())
  })
}

export function saveAnswerOpenPreference(alwaysOpen: boolean): Promise<AnswerEditResult> {
  return editAnswerPractice((latest) => latest.alwaysOpen === alwaysOpen ? latest : { ...latest, alwaysOpen })
}
