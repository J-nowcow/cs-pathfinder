'use client'

import { type ReactNode, type Ref } from 'react'
import { isAnswerBusy, type AnswerTurn } from './useLocalHomeAnswer'
import { questionSnapshot } from './question-stars'
import { SaveQuestionStar } from './SaveQuestionStar'
import { LocalAnswerEvidence } from './LocalAnswerEvidence'
import { deviceStudyModelName } from './home-dialog-context'

const descriptions: Record<AnswerTurn['status'], string> = {
  waiting: '기기에서 답변을 준비하고 있어요.',
  queued: '이 기기에서 다른 답변을 만들고 있어요. 끝나면 시작해요.',
  'loading-model': '이 기기에서 모델을 불러오고 있어요. 잠시 걸릴 수 있어요.',
  writing: '답변을 쓰고 있어요.',
  done: '답변이 끝났어요.',
  stopped: '답변을 멈췄어요.',
  'queue-timeout': '기기가 사용 중이라 차례가 오지 않았어요. 잠시 뒤 다시 물어보세요.',
  timeout: '답변을 받기까지 너무 오래 걸렸어요. 같은 질문으로 다시 물을 수 있어요.',
  unavailable: '기기에서 AI 답변을 받지 못했어요. 다시 묻거나 별타래 자료를 볼 수 있어요.',
  busy: '이 기기에서 다른 답변을 만드는 중이에요. 잠시 뒤 다시 물어보세요.',
  'no-answer': '표시할 답변을 받지 못했어요. 질문을 바꾸거나 다시 물을 수 있어요.',
  incomplete: '답변을 끝까지 받지 못했어요.',
  'check-only': '입력값으로 확인한 결과를 표시했어요.',
}

const delimitedEquation = /\\\[([\s\S]*?)\\\]|\\\(([\s\S]*?)\\\)/g

function readableEquations(text: string) {
  return text.replace(delimitedEquation, (original, block, inline) => {
    const source: string = block ?? inline
    let formula = source.replace(/\\text\{([^{}\\]+)\}/g, '$1')
      .replace(/\\(?:times|cdot|div)\b/g, operator => operator === '\\div' ? ' ÷ ' : ' × ')
      .replace(/\\(?:,|;|!)/g, ' ')
    const group = (part: string) => /^[\p{L}\p{N}.]+$/u.test(part) ? part : `(${part})`
    const fraction = /\\frac\{([^{}]+)\}\{([^{}]+)\}/g
    while (formula.includes('\\frac{')) {
      const next = formula.replace(fraction, (_, numerator, denominator) =>
        `(${group(numerator.trim())} ÷ ${group(denominator.trim())})`)
      if (next === formula) break
      formula = next
    }
    // Leave unfamiliar notation intact. The raw answer is used for recall and follow-ups.
    return /[\\{}^_&]/.test(formula) ? original : formula.replace(/\s+/g, ' ').trim()
  })
}

function Inline({ text }: { text: string }) {
  return text.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/g).map((part, i) =>
    part.startsWith('`') && part.endsWith('`') && part.length > 2 ? <code key={i}>{part.slice(1, -1)}</code>
      : part.startsWith('**') && part.endsWith('**') && part.length > 4 ? <strong key={i}>{part.slice(2, -2)}</strong>
        : readableEquations(part))
}

type Block = { kind: 'text' | 'code' | 'list' | 'ordered'; lines: string[]; start?: number }
const listItem = /^(?:[-*+]|(\d{1,9})[.)])\s+/

export function AnswerText({ answer }: { answer: string }) {
  const blocks: Block[] = []
  let code: Block | null = null
  for (const line of answer.split('\n')) {
    if (line.trimStart().startsWith('```')) {
      if (code) code = null
      else {
        code = { kind: 'code', lines: [] }
        blocks.push(code)
      }
    } else if (code) code.lines.push(line)
    else {
      const text = line.trim()
      if (!text) {
        if (blocks.at(-1)?.lines.length) blocks.push({ kind: 'text', lines: [] })
        continue
      }
      const list = text.match(listItem)
      const start = list?.[1] === undefined ? undefined : Number(list[1])
      const kind = start !== undefined ? 'ordered' : list ? 'list' : 'text'
      const value = list ? text.slice(list[0].length) : text.replace(/^#{1,6}\s+/, '')
      const last = blocks.at(-1)
      if (last?.kind === kind && (start === undefined || start === (last.start ?? 1) + last.lines.length)) {
        last.lines.push(value)
      } else blocks.push({ kind, lines: [value], start })
    }
  }
  return <div className="sk-ai-text">{blocks.map(({ kind, lines, start }, i) => {
    if (!lines.length) return null
    if (kind === 'code') return <pre key={i} tabIndex={0} aria-label="코드 예시"><code>{lines.join('\n')}</code></pre>
    if (kind === 'list' || kind === 'ordered') {
      const Tag = kind === 'ordered' ? 'ol' : 'ul'
      return <Tag key={i} start={start}>{lines.map((line, j) => <li key={j}><Inline text={line} /></li>)}</Tag>
    }
    return <p key={i}><Inline text={lines.join('\n')} /></p>
  })}</div>
}

export function LocalHomeAnswer({ current, previous, heading, stop, retry, clear, edit, experiment, practice, application }: {
  current: AnswerTurn
  previous: AnswerTurn[]
  heading: Ref<HTMLHeadingElement>
  stop: () => void
  retry: () => void
  clear: () => void
  edit?: () => void
  experiment?: { path: string; label: string }
  practice?: ReactNode
  application?: ReactNode
}) {
  const busy = isAnswerBusy(current.status)
  const complete = current.status === 'done' || current.status === 'check-only'
  const partial = Boolean(current.answer) && !busy && !complete
  const calculation = current.evidence?.calculation
  const snapshot = questionSnapshot(current)

  return <section className="sk-ai-result" aria-labelledby="sk-ai-title">
    {previous.length > 0 && <details className="sk-ai-history sk-ai-previous">
      <summary>앞에서 나눈 질문 {previous.length}개</summary>
      {previous.map((turn, index) => <article className="sk-ai-past" key={index}>
        <h4>{turn.question}</h4>
        {turn.evidence?.calculation && <>
          <p><strong>{turn.evidence.calculation.summary}</strong> <span>· {turn.evidence.calculation.fromInput ? '질문에 적은 설정값' : turn.evidence.calculation.example ? '앞 예시의 값과 결과' : '입력값으로 확인한 결과'}</span></p>
          <p><Inline text={turn.evidence.calculation.detail} /></p>
        </>}
        {turn.answer && <>
          <p className="sk-ai-label">{turn.clarification ? '질문 조건 확인' : '기기 AI의 설명'}{turn.model && !turn.clarification && ` · ${deviceStudyModelName[turn.model]}`}</p>
          <AnswerText answer={turn.answer} />
        </>}
      </article>)}
    </details>}
    <div className="sk-ai-heading">
      <div>
        <p className="sk-ai-label">지금 질문</p>
        <h3 id="sk-ai-title" tabIndex={-1} ref={heading}>{current.question}</h3>
      </div>
      <div className="sk-ai-actions">
        {busy && <button type="button" onClick={stop}>{current.status === 'queued' ? '대기 취소' : '답변 멈추기'}</button>}
        <button type="button" onClick={clear}>새로 묻기</button>
      </div>
    </div>
    <p className={complete ? 'sk-ai-status sr-only' : 'sk-ai-status'} role="status" aria-atomic="true">
      {current.clarification && complete ? '질문 조건을 확인해 주세요.' : descriptions[current.status]}{partial ? ' 받은 부분은 다음 질문에 이어지지 않아요.' : ''}
    </p>
    {calculation && <div className="sk-ai-proof">
      <p className="sk-ai-label">{calculation.fromInput ? '질문에 적은 설정값' : calculation.example ? '앞 예시의 값과 결과' : '입력값으로 확인한 결과'}</p>
      <p className="sk-ai-value">{calculation.summary}</p>
      <p><Inline text={calculation.detail} /></p>
    </div>}
    <div aria-busy={busy} className={partial ? 'sk-ai-partial' : undefined}>
      {current.answer && <>
        <p className="sk-ai-label sk-ai-answer-label">
          {current.clarification ? '질문 조건 확인' : partial ? '받은 부분 · 기기 AI' : '기기 AI의 설명'}
          {current.model && !current.clarification && ` · ${deviceStudyModelName[current.model]}`}
          {!current.clarification && <span className="sk-ai-uncertainty">{' '}AI 설명에는 틀린 내용이 있을 수 있어요.</span>}
        </p>
        <AnswerText answer={current.answer} />
        {complete && !current.clarification && !calculation && (current.evidence?.supplied
          ? <p className="sk-ai-note">질문에 적은 내용을 AI에 건넸어요.</p>
          : !current.evidence?.sources.length && <p className="sk-ai-note">이 답에 연결된 참고 자료가 없어요. 짧은 글이나 설정을 붙여 물어볼 수 있어요.</p>)}
      </>}
    </div>
    {!!current.evidence?.sources.length && <LocalAnswerEvidence sources={current.evidence.sources} />}
    {practice}
    {snapshot && <SaveQuestionStar key={current.question} snapshot={snapshot} />}
    <div className="sk-ask-next">
      {!busy && current.status !== 'done' && <button type="button" onClick={retry}>같은 질문으로 다시 묻기</button>}
      {!busy && !complete && edit && <button type="button" onClick={edit}>질문 고쳐 쓰기</button>}
      {experiment && <a href={experiment.path} target="_blank" rel="noopener noreferrer">
        {experiment.label} <span aria-hidden="true">↗</span><span className="sr-only"> (새 탭)</span>
      </a>}
    </div>
    {snapshot && application}
  </section>
}
