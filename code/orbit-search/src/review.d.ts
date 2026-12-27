import type { CacheState, GitState, RagState } from './model.js'

type Challenge = {
  context: string
  scenario: string
  switchLabel?: string | null
  choices: string[]
  action: string
  run(variant?: boolean): { answer: string; reason: string }
}

export function reviewChallenge(topic: 'cache', state: CacheState): Challenge
export function reviewChallenge(topic: 'rag', state: RagState): Challenge
export function reviewChallenge(topic: 'git', state: GitState): Challenge | null
