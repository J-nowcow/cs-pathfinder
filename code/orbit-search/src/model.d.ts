export type Topic = 'rag' | 'cache' | 'git'
export type CacheState = {
  origin: 'before' | 'after'
  stored: 'before' | 'after' | null
  fresh: boolean
  requests: number
  result: 'idle' | 'server' | 'cache'
}
type RagState = { document: 'before' | 'after'; indexed: 'before' | 'after' }
type GitState = { commits: number }
export type Star =
  | { topic: 'rag'; question: string; state: RagState }
  | { topic: 'cache'; question: string; state: CacheState }
  | { topic: 'git'; question: string; state: GitState }

export const topics: Record<Topic, {
  name: string
  description: string
  questions: { id: string; text: string }[]
}>
export class InvalidStarsError extends Error {}
export const storageKey: string
export function questionFor(topic: Topic, id: string): { id: string; text: string } | undefined
export function initialState(topic: 'cache'): CacheState
export function changeState(topic: 'cache', state: CacheState, action: 'edit' | 'expire' | 'request'): CacheState
export function readSavedStars(storage: () => Pick<Storage, 'getItem'>): { entries: Star[]; available: boolean }
export function saveStar(storage: Pick<Storage, 'getItem' | 'setItem'>, topic: 'cache', question: string, state: CacheState): boolean
