import type { Topic } from './model.js'

export type PublicSearchPage = {
  path: string
  title: string
  kind: 'experiment' | 'practice' | 'reading'
  collection?: string
  description?: string
  terms?: readonly string[]
  providesExplanation?: true
  relatedExperiment?: { path: string; label: string }
}

type QuestionResult = {
  topic: Topic
  question: string
  title: string
  kind: 'question'
  description: string
  terms: readonly string[]
}

export function createSearch(
  items: readonly PublicSearchPage[],
  options?: { matchDescriptions?: boolean; requireExact?: boolean; minTerms?: number },
): (query: string) => {
  state: 'prompt' | 'empty' | 'results'
  entries: (PublicSearchPage | QuestionResult)[]
}
