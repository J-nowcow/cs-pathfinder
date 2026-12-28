import ts from 'typescript'

const phases = ['동기', '마이크로태스크', '타이머']

function member(node, object, property) {
  return ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression)
    && node.expression.text === object && node.name.text === property && !node.questionDotToken
}

function literal(node) {
  if (ts.isStringLiteral(node) || ts.isNumericLiteral(node)) return node.text
  return null
}

function logValue(expression) {
  if (!ts.isCallExpression(expression) || !member(expression.expression, 'console', 'log')
    || expression.arguments.length !== 1 || expression.questionDotToken) return null
  return literal(expression.arguments[0])
}

function callbackValue(expression) {
  if (!expression || !ts.isArrowFunction(expression) || expression.modifiers?.length || expression.parameters.length) return null
  if (!ts.isBlock(expression.body)) return logValue(expression.body)
  const { statements } = expression.body
  return statements.length === 1 && ts.isExpressionStatement(statements[0]) ? logValue(statements[0].expression) : null
}

function phaseOf(expression) {
  const sync = logValue(expression)
  if (sync !== null) return [0, sync]
  if (!ts.isCallExpression(expression) || expression.questionDotToken) return null
  const { arguments: args, expression: callee } = expression
  if (ts.isIdentifier(callee) && callee.text === 'setTimeout' && args.length === 2
    && ts.isNumericLiteral(args[1]) && Number(args[1].text) === 0) return [2, callbackValue(args[0])]
  if (ts.isIdentifier(callee) && callee.text === 'queueMicrotask' && args.length === 1) return [1, callbackValue(args[0])]
  if (!ts.isPropertyAccessExpression(callee) || callee.name.text !== 'then' || callee.questionDotToken
    || !ts.isCallExpression(callee.expression) || args.length !== 1) return null
  const resolved = callee.expression
  if (!member(resolved.expression, 'Promise', 'resolve') || resolved.questionDotToken
    || !(resolved.arguments.length === 0 || resolved.arguments.length === 1 && literal(resolved.arguments[0]) !== null)) return null
  return [1, callbackValue(args[0])]
}

function codeEvents(code) {
  // Parse syntax only. Declarations, expressions outside the allowlist and
  // unknown callbacks mean the trace is unsupported. No emitted code is run.
  const file = ts.createSourceFile('learner-input.js', code, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS)
  if (file.parseDiagnostics.length || file.statements.length > 12) return []
  const events = file.statements.map(statement => ts.isExpressionStatement(statement) ? phaseOf(statement.expression) : null)
  return events.some(event => !event || event[1] === null) ? [] : events
}

const plainLabel = String.raw`(?:["'“‘\x60]([\p{L}\p{N}_-]{1,20})["'”’\x60]|\b([A-Z][A-Z0-9_-]{0,11}))`
const patterns = [
  new RegExp(String.raw`${plainLabel}(?:을|를|이|가)?\s*(?:찍|출력|기록)`, 'gu'),
  new RegExp(String.raw`(?:이미\s*(?:이행|완료|해결)된\s*[Pp]romise(?:의)?\s*(?:then(?:\(\))?)|queueMicrotask(?:\(\))?)(?:으?로|에는|에|에서)\s*${plainLabel}`, 'gu'),
  new RegExp(String.raw`(?:타이머|timeout)(?:으?로|에는|에|에서)\s*${plainLabel}`, 'gu'),
]
function proseEvents(question) {
  if (/await|async|setImmediate|nextTick|reject|중첩|취소|지연값|콜백\s*안|상태에\s*따라/iu.test(question)) return []
  const events = patterns.flatMap((pattern, phase) => [...question.matchAll(pattern)].map(match => ({
    phase, label: match[1] ?? match[2], position: match.index + match[0].lastIndexOf(match[1] ?? match[2]),
  })))
  const positions = new Map()
  for (const event of events) {
    if (!positions.has(event.position) || event.phase > positions.get(event.position).phase) positions.set(event.position, event)
  }
  if (events.filter(event => event.phase === 2).length > 1) return []
  const namedInQuestion = [...question.matchAll(/\b([A-Z][A-Z0-9_-]{0,11})\b/gu)]
    .filter(match => !/^(?:JS|HTML|DOM|HTTP)$/u.test(match[1]))
  const mentions = [
    [1, /\bPromise\b|\bqueueMicrotask\b/gu],
    [2, /타이머|\b(?:setTimeout|timeout)\b/gu],
  ]
  if (mentions.some(([phase, pattern]) => [...question.matchAll(pattern)].length > events.filter(event => event.phase === phase).length)) return []
  if (namedInQuestion.some(match => !positions.has(match.index))) return []
  return [...positions.values()].sort((a, b) => a.position - b.position).map(({ phase, label }) => [phase, label])
}

export function eventTraceCheck(questions) {
  const latest = questions.at(-1)
  const snippets = [...latest.matchAll(/```(?:javascript|js)?[ \t]*\n([^]+?)```/giu)]
  if (snippets.length > 1) return
  const events = snippets.length ? codeEvents(snippets[0][1]) : proseEvents(latest)
  const byPhase = phases.map((name, phase) => [name, events.filter(([id]) => id === phase).map(([, label]) => label)])
  if (byPhase.filter(([, values]) => values.length).length < 2) return
  const output = byPhase.flatMap(([, values]) => values)
  const groups = byPhase.filter(([, labels]) => labels.length).map(([name, labels]) => name + ' ' + labels.join(' → '))
  return {
    summary: output.join(' → '),
    detail: groups.join(' · ') + '. 동기 코드가 끝나면 마이크로태스크를 비운 뒤 다음 작업을 시작해요.',
    explanation: '브라우저에서 동기 코드가 끝난 뒤 준비된 마이크로태스크와 타이머 작업은 어떤 순서로 실행되나요?',
    accepts(answer) {
      return /동기.*(?:마이크로태스크|마이크로 태스크).*(?:타이머|다음 작업)/su.test(answer)
        && !/(?:타이머|다음 작업).{0,25}마이크로.{0,10}보다 먼저|마이크로.{0,20}타이머.{0,10}(?:이후|뒤)/u.test(answer)
    },
  }
}
