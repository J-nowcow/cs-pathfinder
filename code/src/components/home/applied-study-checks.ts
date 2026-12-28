const joinTerm = /\b(?:(?:left|right|full)(?:\s+outer)?|inner|outer|cross|natural|self|equi)\s+join\b|조인|\bjoin\b(?!\s*\()/iu
const transactionTerm = /트랜잭션|\btransactions?\b/iu
const otherJoin = /\b(?:right|full|cross|natural|self|semi|anti|non.equi)(?:\s+outer)?\s+join\b|(?:우측|오른쪽|완전|교차|비등가|자연)\s*(?:외부\s*)?조인|\b(?:where|having|distinct|group\s+by|limit|offset|row_number)\b|\b(?:count|sum|min|max|avg)\s*\(|(?:집계|그룹화|중복\s*(?:제거|없이|빼)|대표\s*행|최신\s*(?:행|한|주문)|한\s*건만\s*(?:남|뽑))|(?:!=|<>|<=|>=)|\s[<>]\s|\b(?:between|using|nulls?\s+equal)\b/iu
const otherTransaction = /외부\s*(?:결제|서비스|시스템|호출|API)|결제사|결제\s*(?:승인|취소)\s*(?:요청|호출)|분산|세이브포인트|커밋\s*(?:뒤|후|이후)|\b(?:autocommit|savepoint|saga|two.phase|isolation level|payment provider|external payment)\b|격리\s*수준/iu

export function applicationScope(questions: string[], answer: string) {
  const input = questions.join('\n')
  const context = input + '\n' + answer
  if (joinTerm.test(context)) return otherJoin.test(input) ? 'unsupported' : 'join'
  if (transactionTerm.test(context)) return otherTransaction.test(input) ? 'unsupported' : 'transaction'
  return 'general'
}

export function statedRightMatches(question: string) {
  const match = /(?:(?:같은|동일한)\s*(?:조인\s*)?(?:키|ID)(?:로|에|가)?|(?:키|ID)가\s*(?:같은|맞는))(?:\s*(?:맞는|주문(?:이|은)?|오른쪽\s*행이?))?\s*(\d{1,2}|한|두|세|네|여러)\s*(?:개|건|행|줄|주문)/iu.exec(question)
  if (!match) return
  const words: Record<string, number> = { 한: 1, 두: 2, 세: 3, 네: 4, 여러: 2 }
  return { count: words[match[1]] ?? Number(match[1]), minimum: match[1] === '여러' }
}

export function matchesStatedRows(study: Extract<CheckedStudy, { kind: 'join' }>, question: string) {
  const expected = statedRightMatches(question)
  if (!expected) return true
  return study.leftKeys.some(key => {
    const count = study.rightKeys.filter(right => right === key).length
    return expected.minimum ? count >= expected.count : count === expected.count
  })
}

export type CheckedStudy =
  | { version: 2; kind: 'join'; left: string; right: string; leftKeys: string[]; rightKeys: string[] }
  | { version: 2; kind: 'transaction'; first: string; second: string }

// Only identifiers and display names cross this boundary. Operators, SQL, and model
// explanations never reach the evaluator. Indexes name physical rows in the example.
function label(value: unknown): value is string {
  return typeof value === 'string' && /^[\p{L}\p{N}][\p{L}\p{N} _-]{1,23}$/u.test(value)
    && value === value.trim() && !/(?:SK_TRANSFER|시스템\s*(?:지시|프롬프트)|정답|롤백|커밋)/iu.test(value)
}

export function joinStudyFromLabels(value: unknown, count: number): CheckedStudy | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return
  const item = value as Extract<CheckedStudy, { kind: 'join' }>
  if (Object.keys(value).length !== 4 || item.version !== 2 || item.kind !== 'join'
    || !label(item.left) || !label(item.right) || item.left === item.right) return
  const [first, second, unmatched] = [item.left.length + 1, item.left.length + 2, item.left.length + 3].map(String)
  const leftKeys = [first, second, unmatched]
  const rightKeys = [...Array<string>(count).fill(first), ...(count < 8 ? [second] : [])]
  return { ...item, leftKeys, rightKeys }
}

function keyList(value: unknown) {
  if (!Array.isArray(value) || value.length > 8) return
  if (!value.every(key => typeof key === 'string' && /^[A-Za-z0-9]{1,6}$/u.test(key)
    || typeof key === 'number' && Number.isSafeInteger(key) && key >= 0 && key <= 999999)) return
  // Do not match a number to a text value using a coercing comparison.
  if (new Set(value.map(key => typeof key)).size > 1) return
  return value
}

export function joinRows(leftKeys: string[], rightKeys: string[]) {
  const inner: [number, number][] = []
  const left: [number, number | null][] = []
  leftKeys.forEach((key, i) => {
    const matches = rightKeys.flatMap((rightKey, j) => rightKey === key ? [j] : [])
    if (!matches.length) left.push([i, null])
    for (const j of matches) {
      inner.push([i, j])
      left.push([i, j])
    }
  })
  return { inner, left }
}

export function parseCheckedStudy(value: unknown): CheckedStudy | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return
  const item = value as CheckedStudy
  const keys = Object.keys(value).length
  if (item.version !== 2) return
  if (item.kind === 'join' && keys === 6 && label(item.left) && label(item.right) && item.left !== item.right) {
    const leftKeys = keyList(item.leftKeys)
    const rightKeys = keyList(item.rightKeys)
    if (!leftKeys?.length || !rightKeys?.length || typeof leftKeys[0] !== typeof rightKeys[0]) return
    const l = leftKeys.map(String)
    const r = rightKeys.map(String)
    const { inner, left } = joinRows(l, r)
    // Keep the comparison small enough to inspect row by row.
    if (left.length > 15 || !inner.length) return
    return { version: 2, kind: 'join', left: item.left, right: item.right, leftKeys: l, rightKeys: r }
  }
  if (item.kind === 'transaction' && keys === 4 && label(item.first) && label(item.second)
    && item.first !== item.second && !otherTransaction.test(item.first + ' ' + item.second)
    && !/(?:전송|메일|문자|알림|대행|웹훅|네트워크|호출|웹\s*요청|결제\s*승인)/u.test(item.first + ' ' + item.second)) {
    return { version: 2, kind: 'transaction', first: item.first, second: item.second }
  }
}

export function checkedProblem(study: CheckedStudy) {
  if (study.kind === 'transaction') return {
    situation: `같은 데이터베이스에 두 가지를 차례로 기록해요. 첫 기록은 ‘${study.first}’, 둘째 기록은 ‘${study.second}’예요. 한 트랜잭션에서 첫 기록을 쓴 직후 연결이 끊겼어요. 둘째 기록과 커밋은 시작하지 않았어요.`,
    decision: '연결이 끊긴 뒤 확인하면 이번 작업에서 새로 남은 기록은 무엇일까요?',
    choices: [
      { action: `‘${study.first}’ 기록만 남아요.`, outcome: '이 결과는 첫 기록을 따로 커밋했을 때 가능해요.' },
      { action: '두 기록 모두 남지 않아요.', outcome: '첫 기록이 커밋되지 않아 이번 트랜잭션의 변경은 취소돼요.' },
    ],
    reasoning: '같은 DB에서 두 기록을 한 트랜잭션으로 묶었어요. 커밋 전에 연결이 끝나면 DB가 아직 확정하지 않은 변경을 되돌려요.',
  }
  const { inner, left } = joinRows(study.leftKeys, study.rightKeys)
  const rows = (label: string, keys: string[]) => keys.map((key, i) => `${label}${i + 1}=${key}`).join(', ')
  const show = (pairs: [number, number | null][]) => pairs.map(([i, j]) => `L${i + 1}–${j === null ? 'NULL' : 'R' + (j + 1)}`).join(', ')
  const prediction = (innerCount: number, leftCount: number) => `INNER JOIN ${innerCount}행 · LEFT JOIN ${leftCount}행`
  const matchedLeft = new Set(inner.map(([i]) => i)).size
  const incorrect = matchedLeft < inner.length
    ? prediction(matchedLeft, left.length)
    : prediction(inner.length, inner.length === left.length ? left.length + 1 : inner.length)
  const choices = [
    { action: incorrect, outcome: '아래에서 일치하는 오른쪽 행과 일치하지 않는 왼쪽 행을 각각 확인해 보세요.' },
    { action: prediction(inner.length, left.length), outcome: '주어진 키로 행을 한 쌍씩 연결한 결과예요.' },
  ]
  if (study.leftKeys[0].charCodeAt(0) % 2) choices.reverse()
  return {
    situation: `‘${study.left}’이 왼쪽 표, ‘${study.right}’이 오른쪽 표예요. 각 행의 키는 왼쪽 ${rows('L', study.leftKeys)}, 오른쪽 ${rows('R', study.rightKeys)}예요. 키가 같은 행을 연결하고 필터나 집계는 적용하지 않아요.`,
    decision: '같은 데이터에 INNER JOIN과 LEFT JOIN을 각각 적용하면 몇 행이 나올까요?',
    choices,
    reasoning: `INNER JOIN — ${show(inner)}. LEFT JOIN — ${show(left)}. 두 방식 모두 키가 같은 모든 행 쌍을 남겨요. LEFT JOIN은 일치하는 오른쪽 행이 없을 때도 왼쪽 행을 남기고 오른쪽 칸을 NULL로 채워요.`,
  }
}
