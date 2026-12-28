import { applicationScope, checkedProblem, matchesStatedRows, parseCheckedStudy, type CheckedStudy } from './applied-study-checks.ts'

export type AppliedStudy = {
  version: 1
  concept: string
  situation: string
  decision: string
  choices: { action: string; outcome: string }[]
  reasoning: string
}
export type StudyApplication = AppliedStudy | CheckedStudy

const unsafe = /[\p{Cc}\p{Cf}]|<\/?[a-z][\w-]*(?:\s|\/?>)|<\||https?:|www\.|\x60{3}|\[[^\]]+\]\(|(?:system|developer|user|assistant)\s*[:：]|(?:시스템|개발자)\s*(?:프롬프트|메시지)|내부\s*(?:지시|추론)|SK_TRANSFER|(?:JSON|스키마|프롬프트)(?:만|을|를|에|\s*형식)/iu
const fold = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

export function parseAppliedStudy(value: unknown): AppliedStudy | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return
  const keys = Object.keys(value)
  if (keys.length !== 6 || !['version', 'concept', 'situation', 'decision', 'choices', 'reasoning'].every(key => keys.includes(key))) return
  const { version, concept, situation, decision, choices, reasoning } = value as AppliedStudy
  const line = (text: unknown, min: number, max: number): text is string => typeof text === 'string'
    && text === text.trim() && text.length >= min && text.length <= max && !unsafe.test(text)
  if (version !== 1 || !line(concept, 2, 48) || !line(situation, 22, 380) || !line(decision, 12, 180)
    || !line(reasoning, 16, 340) || !/[가-힣]/u.test(situation + decision) || !/[?？]$/u.test(decision)
    || !Array.isArray(choices) || choices.length < 2 || choices.length > 3
    || !choices.every(choice => choice && Object.keys(choice).length === 2
      && line(choice.action, 4, 160) && line(choice.outcome, 12, 280))
    || new Set(choices.map(choice => fold(choice.action))).size !== choices.length
    || new Set(choices.map(choice => fold(choice.outcome))).size !== choices.length
    || new Set([situation, decision, reasoning].map(fold)).size !== 3) return
  return { version, concept, situation, decision, choices, reasoning }
}

export function relatesToAnswer(study: AppliedStudy, question: string, answer: string) {
  const concept = fold(study.concept)
  const situation = fold(study.situation)
  const originalQuestion = fold(question)
  const originalAnswer = fold(answer)
  if (concept.length < 2 || /^(?:기술|원리|방법|데이터|사용|결과|질문|개발|코드|문제|상황)$/u.test(concept)) return false
  const actions = fold(study.choices.map(choice => choice.action).join(' '))
  const term = study.concept.normalize('NFKC').toLowerCase()
  const originalContext = (question + '\n' + answer).normalize('NFKC').toLowerCase()
  const inContext = /^[a-z][a-z\d_-]*$/u.test(term)
    ? originalContext.match(/[a-z][a-z\d_-]*/gu)?.includes(term)
    : originalQuestion.includes(concept) || originalAnswer.includes(concept)
  return inContext === true
    && (fold(study.decision).includes(concept) || situation.includes(concept) || actions.includes(concept))
    && !originalAnswer.includes(situation) && fold(study.decision) !== originalQuestion
    && !/(?:테이블|표|클래스|함수|객체|배열)\s+[A-Z]\s*(?:와|과|,|및)\s*[A-Z](?![A-Z\d_-])/u.test(study.situation)
    && !/(?:뜻|정의|개념)(?:은|는|이|가)?\s*(?:무엇|뭔가|뭐예|뭐야)|(?:배운|이해한).{0,18}(?:설명해|정리해)\s*(?:보|주)/u.test(study.decision)
}

export function acceptedApplication(value: unknown, question: string, answer: string, questions = [question]): StudyApplication | undefined {
  const scope = applicationScope(questions, answer)
  const checked = parseCheckedStudy(value)
  if (checked) return checked.kind === scope && (checked.kind !== 'join' || matchesStatedRows(checked, question)) ? checked : undefined
  if (scope !== 'general') return
  const study = parseAppliedStudy(value)
  if (!study || !relatesToAnswer(study, question, answer)) return
  const { concept, situation, decision, choices, reasoning } = study
  const exerciseText = [concept, situation, decision, ...choices.flatMap(({ action, outcome }) => [action, outcome]), reasoning].join(' ')
  if (applicationScope([exerciseText], '') !== 'general') return
  if (/(?:해야\s*할까요|쓸까요|사용할까요|쓰겠습니까|사용하겠습니까)[?？]$/u.test(decision)
    && choices.some(({ action }) => /(?:사용|적용)(?:하지)?\s*(?:않음|않습니다)?[.!]?$/u.test(action))) return
  if (/어떤\s*(?:방식|알고리즘|포인터|함수|속성|기술|명령|방법)/u.test(decision)
    && choices.some(({ action }) => {
      const name = fold(action.replace(/\s*(?:포인터|알고리즘|함수|방식|방법)?\s*(?:을|를)?\s*(?:사용|적용|선택)(?:합니다|해요)?[.!]?$/u, ''))
      return name.length >= 4 && fold(decision).includes(name)
    })) return
  if (/순환|사이클|\bcycle\b/iu.test(exerciseText)
    && situation.split(/[.!?。]+\s*/u).some(sentence =>
      /(?:마지막\s*(?:노드|항목)|꼬리).{0,28}\bnull\b|\b(?:last node|tail)\b.{0,28}\bnull\b/iu.test(sentence)
      && !/(?:가리키는지|일지|수도|(?:아닐|없을) 수)/u.test(sentence))) return
  return study
}

export function presentApplication(study: StudyApplication) {
  return study.version === 2 ? checkedProblem(study) : study
}
