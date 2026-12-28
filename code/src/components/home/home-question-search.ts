import { createSearch, type PublicSearchPage } from '../../../orbit-search/src/search.js'

const conversational = new Set([
  '나는', '제가', '내가', '그냥', '좀', '더', '한번', '무슨', '일이', '일은', '일', '뭐야', '뭔가요',
  '생겨', '생겨요', '생기는지', '생기나요', '생기나', '일어나', '일어나는지', '일어나요', '일어나나요',
  '벌어져', '벌어져요', '벌어지는지', '벌어지나요', '나면', '거야', '건가요', '쉽게', '간단하게',
  '설명해', '설명해주세요', '알려줘', '알려주세요', '뭐예요', '뭐에요', '뭐지',
  '알고', '싶어', '궁금해', '궁금해요', '궁금합니다',
])
const broad = new Set(['서버', '개발', '기술', '프로그래밍', '질문', '설명', '방법', '개념', '원리', '작동', '검색'])
const particles = /(?:에서는|으로는|에는|이라면|이란|에서|으로|까지|은|는|을|를|이|가|에|도|의)$/u

const reasonQuestion = /^이유(?:는|가|를)?$/u
const slower = /^(?:느려(?:요|져(?:요)?|지나요|지는지)?|느린|느리(?:지|나요))$/u

const actions = [
  [/^(?:입력(?:하면|하고|했을|했는데|하면요|하는|하기|할)?|치(?:고|면|는|기))$/u, '입력'],
  [/^(?:걸면|달면|붙이면|추가하면|만들면|설정하면)$/u, '설정'],
  [/^(?:빨라(?:요|져(?:요)?|지나요|지는지)?|빠른|빠르지|빠르나요|속도)$/u, '성능'],
] as const

export const maxHomeQuestion = 300

function terms(question: string) {
  const text = question.normalize('NFKC').toLowerCase()
    .replace(/(^|\s)엔터(?:를)?\s+누르(?:면|고)(?=\s|[?.,!]|$)/gu, '$1')
  const tokens = (text.match(/[\p{L}\p{N}]+/gu) ?? [])
    .filter(word => !conversational.has(word))
    .map(word => {
      const action = actions.find(([pattern]) => pattern.test(word))
      if (action) return action[1]
      return /^[a-z\d]+[가-힣]+$/u.test(word) ? word.replace(particles, '') : word
    })
  // Keep qualifiers such as "서버" in a real query. Alone, they are too broad.
  if (tokens.every(word => broad.has(word) || broad.has(word.replace(particles, '')))) return ''
  return tokens.join(' ')
}

export function createHomeQuestionSearch(catalog: readonly PublicSearchPage[]) {
  const search = createSearch(catalog, { matchDescriptions: false })
  const findExplanation = createSearch(catalog.filter(entry => entry.providesExplanation), { requireExact: true })
  const byPath = new Map(catalog.map(entry => [entry.path, entry]))
  const findByTitle = createSearch(catalog.map(({ path, title, kind }) => ({ path, title, kind })), {
    matchDescriptions: false, minTerms: 2,
  })
  return (question: string) => {
    const query = terms(question)
    const explanation = findExplanation(query).entries.find((entry): entry is PublicSearchPage => (
      'path' in entry && Boolean(entry.description)
    ))
    const matched = search(query).entries
    // A symptom can be phrased differently from a title. Keep every remaining
    // subject word and require two distinct title matches for this fallback.
    const tokens = query.split(' ')
    const related = !matched.length && tokens.some(word => slower.test(word))
      ? findByTitle(tokens.filter(word => !slower.test(word) && !reasonQuestion.test(word)).join(' ')).entries.flatMap(entry => {
        const source = 'path' in entry ? byPath.get(entry.path) : undefined
        return source ? [source] : []
      }) : matched
    const entries = related.filter(entry => !('path' in entry && entry.path === explanation?.path))
    return { explanation, entries: entries.slice(0, 4) }
  }
}

export type HomeQuestionResults = ReturnType<ReturnType<typeof createHomeQuestionSearch>>

export async function loadHomeQuestionSearch() {
  // Only the fixed public index is fetched. The question stays in component state.
  const response = await fetch('/orbit/home-question-catalog.json')
  if (!response.ok) throw new Error('Could not load the public question catalog')
  const catalog: unknown = await response.json()
  if (!Array.isArray(catalog) || !catalog.length || !catalog.every(isCatalogEntry)) {
    throw new Error('Invalid public question catalog')
  }
  return createHomeQuestionSearch(catalog)
}

function isCatalogEntry(value: unknown): value is PublicSearchPage {
  return !!value && typeof value === 'object'
    && 'path' in value && typeof value.path === 'string'
    && /^\/(?:learn\/[a-z0-9/-]+|glossary(?:#[A-Z]+)?|q\/[a-f0-9-]{36})$/.test(value.path)
    && 'title' in value && typeof value.title === 'string'
    && 'kind' in value && (value.kind === 'reading' || value.kind === 'practice' || value.kind === 'experiment')
    && (!('description' in value) || typeof value.description === 'string')
    && (!('collection' in value) || typeof value.collection === 'string')
    && (!('providesExplanation' in value) || value.providesExplanation === true)
    && (!('relatedExperiment' in value) || isExperimentLink(value.relatedExperiment))
    && (!('terms' in value) || (Array.isArray(value.terms) && value.terms.every(term => typeof term === 'string')))
}

function isExperimentLink(value: unknown) {
  return !!value && typeof value === 'object'
    && 'path' in value && typeof value.path === 'string' && /^\/learn\/[a-z0-9/-]+$/.test(value.path)
    && 'label' in value && typeof value.label === 'string'
}
