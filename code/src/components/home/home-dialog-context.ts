export const maxPreviousExample = 900
export const maxLocalStudyQuestion = 600
export type DeviceStudyModel = 'apple' | 'qwen2.5-14b'
export const deviceStudyModelName = { apple: 'Apple 기기 모델', 'qwen2.5-14b': 'Qwen2.5 14B' } as const
export const isDeviceStudyModel = (value: unknown): value is DeviceStudyModel => value === 'apple' || value === 'qwen2.5-14b'

const earlierExample = /(?:방금|앞(?:서|의|에(?:서)?)?|위(?:의|에(?:서)?)?|아까|이전|직전|그|네가|답변(?:에|에서)?|설명(?:에|에서)?)\s*(?:(?:네가|답(?:의|에|에서)?)\s*)?(?:보여\s*준\s*|적(?:어\s*준|은)\s*|말(?:해\s*준|한)\s*|(?:만든|제시한|써\s*준|쓴|든)\s*)?(?:예시|예제|예문|예(?=에서|의|를|는|가|로|\s|$)|코드|샘플)(?![a-z])/iu
const numberedExample = /(\d+|첫|두|세|네|다섯)\s*번째\s*(?:예시|예제|예문|예(?=만|를|와|에서|\s|$)|코드|샘플)|(첫)\s*(?:예시|예제|예문|예(?=만|를|에서|\s|$)|코드|샘플)/iu
const changedPosition = /(\d+|첫|두|세|네|다섯)\s*번째\s*(?:숫자|값|원소|항목)(?:만|를|을)?.{0,35}(?:바꾸|바꿔|변경|대신)/iu
export const ownExample = /```|\[[^\]\n]{1,90}\]|\([^()\n]*\d[^()\n]*,.*?\d[^()\n]*\)/u

export function refersToNumberedExample(question: string) {
  return numberedExample.test(question)
}

export function refersToPreviousExample(question: string) {
  return earlierExample.test(question) || refersToNumberedExample(question)
    || (changedPosition.test(question) && !ownExample.test(question))
}

const proseExample = /^(?:[-*]\s+)?(?:예를\s*들(?:어|면)|예시|가령)(?:\s|[,.:：])|\[\s*[-+]?\d+(?:\s*,\s*[-+]?\d+)+\s*\]/u
const exampleNumbers = ['첫', '두', '세', '네', '다섯']
const codeBlock = /(```[^\n]*\n[\s\S]+?\n[ \t]*```)/u

function numberIndex(ordinal: string) {
  const position = exampleNumbers.indexOf(ordinal)
  return position < 0 ? Number(ordinal) - 1 : position
}

function numberedCodeSection(code: string, ordinal: number) {
  const lines = code.split('\n')
  const marker = /^\s*(?:#|\/\/|--)\s*(?:(\d+)[.):：]|(첫|두|세|네|다섯)\s*번째)(?=\s|$)/u
  const sections = lines.flatMap((line, offset) => {
    const match = line.match(marker)
    return match ? [{ offset, number: numberIndex(match[1] ?? match[2]) }] : []
  })
  if (sections.length < 2 || sections.some(({ number }, index) => number !== index)) return
  const section = sections[ordinal]
  if (!section) return
  const end = sections[ordinal + 1]?.offset ?? lines.length - 1
  return [...lines.slice(0, sections[0].offset), ...lines.slice(section.offset, end), lines.at(-1)].join('\n')
}

export function selectPreviousExample(answer: string, question = '') {
  const pieces = answer.split(codeBlock)
  const numbered = question.match(numberedExample)
  const ordinal = numbered?.[1] ?? numbered?.[2]
  let example
  if (ordinal) {
    const index = numberIndex(ordinal)
    const code = pieces.filter(part => part.startsWith('```'))
    const selected = code.length === 1 ? numberedCodeSection(code[0], index) ?? code[index] : code[index]
    // A second snippet can reuse a literal declared before it. Quote only
    // those declarations, rather than the code of the other example.
    if (selected) {
      const declarations = code.slice(0, index).join('\n').matchAll(/^\s*(?:(?:const|let|var)\s+)?([A-Za-z_$][\w$]*)\s*=\s*(\[[-+\d., \t]+\])\s*;?\s*$/gm)
      const identifiers = new Set(selected.match(/[A-Za-z_$][\w$]*/g))
      const values = [...declarations].filter(([, name]) => identifiers.has(name))
      example = [...values.map(([, name, value]) => `${name} = ${value}`), selected].join('\n')
    } else if (!code.length) {
      const headings = [...answer.matchAll(/^[ \t]*(?:#{1,4}[ \t]*)?(?:예(?:시|제)[ \t]*)?(\d+)[.)：:][ \t]+(?=\S)/gmu)]
      const heading = headings.findIndex(match => Number(match[1]) === index + 1)
      if (heading >= 0 && headings.length > 1 && new Set(headings.map(match => match[1])).size === headings.length) {
        example = answer.slice(headings[heading].index, headings[heading + 1]?.index).trim()
      }
    }
  } else {
    const parts = pieces.flatMap(part => part.startsWith('```') ? [part] : part.split(/\n\s*\n/u))
    example = parts.map(part => part.trim()).filter(part => part.startsWith('```') || proseExample.test(part)).join('\n\n')
  }
  return example && Array.from(example).length <= maxPreviousExample ? example : undefined
}

function numericLists(text: string) {
  return [...text.matchAll(/\[\s*([-+]?\d+(?:\.\d+)?(?:\s*,\s*[-+]?\d+(?:\.\d+)?)+)\s*\]/gu)]
    .map(match => match[1].split(',').map(value => value.trim()))
}

export function singleNumericList(text: string) {
  const lists = new Map(numericLists(text).map(list => [list.join(', '), list]))
  if (lists.size === 1) return lists.values().next().value
}

export function changedExampleValues(question: string, example: string) {
  const ordinal = question.match(changedPosition)?.[1]
  const replacement = question.match(/(?:^|\s)([-+]?\d+(?:\.\d+)?)\s*(?:으?로)\s*(?:바꾸|바꿔|변경)/u)?.[1]
  if (!ordinal || !replacement || ownExample.test(question)) return
  const index = numberIndex(ordinal)
  const candidates = new Map<string, string[]>()
  for (const original of numericLists(example)) {
    const updated = [...original]
    if (index < 0 || index >= updated.length) continue
    updated[index] = replacement
    candidates.set(updated.join(', '), updated)
  }
  if (candidates.size > 1) return { ambiguous: true } as const
  const values = candidates.values().next().value
  if (values) return { values } as const
}

export const referent = /(?:^|\s)(?:이|그)\s*(?:것|거|걸|건|게|경우|방식|기술|방법|설정|값|연결|파일|자리)(?:은|는|이|가|을|를|도|의|에서|으로|로)?(?=\s|[,.?!]|$)|(?:앞서|아까|방금|앞에서|위에서)\s*(?:본|쓴|말한|나온|적은)/u
export const continuation = /^(?:그럼|그러면|그리고|그건|그러니까|만약)|같은\s*(?:값|조건|숫자)|(?:파일\s*)?이름(?:은|이|을)|더\s*쉽게|(?:다시|쉽게)\s*설명|앞서|아까|그대로|바꾸면|바꿔|변경하면/u
export const suppressEarlier = /^(?:별개로|새\s*질문|다른\s*(?:질문|주제)|주제를\s*바꿔|이번엔\s*별개로)/u

const replyPointer = /(?:앞(?:선|의)?|방금|직전|위(?:의)?|그)\s*(?:답변?|설명)(?=에서|의|을|이|에|\s|$)/u

export function mayUsePriorAnswer(question: string) {
  return !suppressEarlier.test(question) && (refersToPreviousExample(question) || referent.test(question)
    || continuation.test(question) || replyPointer.test(question) || /^(?:이어서|계속|둘\s*다|각각|두\s*경우)(?=\s|[?.!]|$)/u.test(question))
}
