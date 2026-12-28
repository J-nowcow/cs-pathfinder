export type Topic = 'rag' | 'cache' | 'git'
export type CacheState = {
  origin: 'before' | 'after'
  stored: 'before' | 'after' | null
  fresh: boolean
  requests: number
  result: 'idle' | 'server' | 'cache'
}
export type RagState = { document: 'before' | 'after'; indexed: 'before' | 'after' }
export type GitState = { commits: number }
export type Star =
  | { topic: 'rag'; question: string; state: RagState }
  | { topic: 'cache'; question: string; state: CacheState }
  | { topic: 'git'; question: string; state: GitState }

export const homeQuestions: Record<Topic, { id: string; text: string; label: string; lesson: string }>
export function savedQuestionFor(topic: Topic, id: string): { id: string; text: string } | undefined
export const topics: Record<Topic, {
  name: string
  description: string
  questions: { id: string; text: string; homeText?: string }[]
}>
export function relatedExperimentHref(topic: 'git', state: GitState): string
export function relatedExperimentHref(topic: 'rag', state: RagState): string
export function relatedHomeState(topic: 'git', entry: unknown): GitState | null
export function relatedHomeState(topic: 'rag', entry: unknown): RagState | null
export function relatedFromHomeFragment(topic: 'git', hash: string): GitState | null
export function relatedFromHomeFragment(topic: 'rag', hash: string): RagState | null
export class InvalidStarsError extends Error {}
export const storageKey: string
export function questionFor(topic: Topic, id: string): { id: string; text: string; homeText?: string } | undefined
export function initialState(topic: 'cache'): CacheState
export function initialState(topic: 'rag'): RagState
export function initialState(topic: 'git'): GitState
export const cacheExpiryPath: string
export function cacheState(state: unknown): CacheState | null
export function cacheExplanationHref(state: CacheState): string
export function cacheFromHomeFragment(hash: string): CacheState | null
export function changeState(topic: 'cache', state: CacheState, action: 'edit' | 'expire' | 'request'): CacheState
export function changeState(topic: 'git', state: GitState, action: 'commit'): GitState
export function changeState(topic: 'rag', state: RagState, action: 'before' | 'after' | 'index'): RagState
export function gitPointers(state: GitState): { main: string; feature: string }
export function searchProject(version: RagState['document']): { command: string }
export function readSavedStars(storage: () => Pick<Storage, 'getItem'>): { entries: Star[]; available: boolean; partial?: true }
export function savedStarForTopic(entries: Star[], topic: Topic, question?: string): Star | undefined
type StarStorage = Pick<Storage, 'getItem' | 'setItem'>
export function saveStar(storage: StarStorage, topic: 'cache', question: string, state: CacheState): boolean
export function saveStar(storage: StarStorage, topic: 'rag', question: string, state: RagState): boolean
export function saveStar(storage: StarStorage, topic: 'git', question: string, state: GitState): boolean
export function removeTopicStars(storage: StarStorage, topic: Topic): void
