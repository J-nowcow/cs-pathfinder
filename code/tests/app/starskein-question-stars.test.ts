import { describe, expect, it } from 'vitest'
import { lessonForQuestion } from '@/components/home/growth-lessons'
import { questionSnapshot, safeQuestionSource } from '@/components/home/question-stars'
import { type AnswerTurn } from '@/components/home/useLocalHomeAnswer'

const turn: AnswerTurn = { question: '질문 <문자열>', answer: '답 `코드`', status: 'done' }
const calculation = { summary: '47', detail: '값을 합쳤어요.', primary: true }

describe('private question stars', () => {
  it.each<AnswerTurn['status']>(['waiting', 'queued', 'loading-model', 'writing', 'stopped', 'timeout', 'queue-timeout', 'no-answer', 'unavailable', 'busy', 'incomplete'])(
    'does not save a draft or failed turn in state %s', status => {
      expect(questionSnapshot({ ...turn, status, evidence: { calculation, sources: [] } })).toBeUndefined()
    },
  )

  it('requires a completed answer or calculation and excludes clarifications', () => {
    expect(questionSnapshot({ ...turn, clarification: true })).toBeUndefined()
    expect(questionSnapshot({ ...turn, answer: '  ' })).toBeUndefined()
    expect(questionSnapshot({ ...turn, status: 'check-only' })).toBeUndefined()
    expect(questionSnapshot({ ...turn, status: 'check-only', evidence: { sources: [], calculation: { ...calculation, summary: '' } } })).toBeUndefined()
    expect(questionSnapshot({ ...turn, status: 'check-only', evidence: { calculation, sources: [] } })).toMatchObject({
      question: turn.question, answer: '', calculation: { summary: '47', detail: calculation.detail },
    })
  })

  it('excludes a generated request for context without excluding an explanation with a follow-up', () => {
    expect(questionSnapshot({ ...turn, answer: '여러 의미가 있어 맥락이 필요해요. 어떤 기술을 뜻하는지 알려 주세요.' })).toBeUndefined()
    expect(questionSnapshot({ ...turn, answer: '이 기술은 묶어 둔 키로 값을 찾아요. 어떤 환경인지 알려 주세요.' })).toBeDefined()
  })

  it('remembers the model of a completed answer but never attributes a calculation to a model', () => {
    expect(questionSnapshot({ ...turn, model: 'qwen2.5-14b' })?.model).toBe('qwen2.5-14b')
    expect(questionSnapshot({ ...turn, model: 'qwen2.5-14b', status: 'check-only', evidence: { calculation, sources: [] } })?.model).toBeUndefined()
  })

  it('saves the selected turn and source titles and links without source excerpts', () => {
    const snapshot = questionSnapshot({
      ...turn, evidence: { supplied: true, sources: [
        { id: 'public', title: '문서', url: 'https://developer.mozilla.org/en-US/docs/Glossary/DNS', summary: '발췌문' },
        { id: 'bad', title: '위험한 주소', url: 'javascript:void(0)', summary: '숨은 원문' },
      ] },
    })
    expect(snapshot).toEqual({
      question: turn.question, answer: turn.answer, supplied: true, calculation: undefined,
      sources: [{ title: '문서', url: 'https://developer.mozilla.org/en-US/docs/Glossary/DNS' }],
    })
  })

  it.each(['//evil.example', '/learn/\\external', 'https://user:pass@example.invalid/', 'javascript:void(0)', 'data:text/html,hi'])(
    'does not render the unsafe link %s', url => expect(safeQuestionSource(url)).toBe(false),
  )
})


describe('growth exercises', () => {
  it.each([
    ['스택이 뭐야?', 'stack'], [' 디바운스？ ', 'delay'], ['Redis가 뭐야?', 'redis'],
    ['Redis와 Kafka는 어떻게 달라요?', undefined], ['콜 스택을 실제 코드로 분석해 줘', undefined],
  ])('maps a topic introduction without attaching an unrelated exercise to %s', (question, expected) => {
    expect(lessonForQuestion(question)).toBe(expected)
  })
})
