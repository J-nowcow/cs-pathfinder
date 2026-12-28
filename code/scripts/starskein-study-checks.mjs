// This module works on measurements and literal values only. It never evaluates
// a source language, opens a file named by a question, or asks the model to run code.
import { eventTraceCheck } from './starskein-study-traces.mjs'
const size = String.raw`(\d+(?:\.\d{1,3})?)\s*px\b`
const property = name => new RegExp(String.raw`(?:^|[^\w-])(?:${name})(?:은|는|이|가)?\s*(?:[:=]\s*)?${size}`, 'iu')
const horizontal = new RegExp(String.raw`(?:좌우|양쪽)\s*(?:padding|패딩)(?:이|은|는)?\s*(?:각각\s*)?${size}`, 'iu')
const symmetricBorder = new RegExp(String.raw`(?:테두리|\bborder)(?:는|가|이)?\s*(?:양쪽|좌우)\s*(?:각각\s*)?${size}`, 'iu')
const leftRightBorder = new RegExp(String.raw`(?:좌우|양쪽)\s*(?:테두리|border)(?:이|은|는|가)?\s*(?:각각\s*)?${size}`, 'iu')
const symmetricPadding = new RegExp(String.raw`(?:padding|패딩)(?:은|는|이)?\s*(?:좌우|양쪽)\s*(?:각각\s*)?${size}`, 'iu')

function boxCheck(questions) {
  const latest = questions.at(-1)
  const sizing = latest.match(/\b(content-box|border-box)\b/ig)
  if (sizing?.length !== 1 || !/(?:width|너비|넓이|px)/iu.test(latest) || /(?:마진|margin).{0,10}포함/iu.test(latest)) return
  const earlier = questions.slice(0, -1).reverse()
  const inputs = /같은|만\s*(?:바꾸|켜|쓰)|그대로|유지/u.test(latest) ? [latest, ...earlier] : [latest]
  if (inputs.some(input => /(?:min|max)-width|%|\b(?:em|rem|vw|calc)\b/iu.test(input))) return
  const read = (...patterns) => {
    for (const input of inputs) {
      for (const pattern of patterns) {
        const value = input.match(pattern)?.[1]
        if (value !== undefined) return Number(value)
      }
    }
  }
  const width = read(property('width|너비'))
  const values = [width,
    read(property('padding-left'), horizontal, symmetricPadding),
    read(property('padding-right'), horizontal, symmetricPadding),
    read(property('border-left-width'), symmetricBorder, leftRightBorder),
    read(property('border-right-width'), symmetricBorder, leftRightBorder),
  ]
  if (values.some(value => value === undefined || value > 100_000)) return
  const extras = values.slice(1).reduce((sum, value) => sum + value, 0)
  const borderBox = sizing[0].toLowerCase() === 'border-box'
  const outside = borderBox ? Math.max(width, extras) : width + extras
  const content = borderBox ? Math.max(0, width - extras) : width
  const fmt = value => String(Number(value.toFixed(3))) + 'px'
  return {
    summary: `테두리까지 ${fmt(outside)}, 내용 ${fmt(content)}`,
    detail: borderBox
      ? `지정한 너비는 ${fmt(width)}예요. 안쪽 여백과 테두리의 합은 ${fmt(extras)}이고 너비에 포함돼요.${width < extras ? ' 내용 너비는 0px 아래로 내려가지 않아요.' : ''} 마진은 포함하지 않아요.`
      : `내용 너비 ${fmt(width)}에 좌우 안쪽 여백과 테두리 ${fmt(extras)}를 더해요. 마진은 포함하지 않아요.`,
    explanation: borderBox
      ? 'CSS에서 border-box를 쓰면 바깥 너비에 무엇이 들어가나요? 안쪽 여백과 테두리가 넓을 때 내용 너비의 최솟값은 어떻게 정하나요?'
      : 'CSS에서 content-box로 지정한 너비에 안쪽 여백과 테두리를 더해야 바깥 너비가 되는 이유는 뭔가요?',
    accepts(answer) { return /패딩|안쪽\s*여백|padding/iu.test(answer) && /테두리|border/iu.test(answer) && !/수직|vertical/iu.test(answer) },
  }
}

const literal = String.raw`(?:NULL|-?\d+(?:\.\d+)?)`
const givenRows = new RegExp(String.raw`\b([a-z][a-z0-9_]*)\s*(?:은|는|이|가|=|:)\s*(?:\[\s*)?(${literal}(?:\s*,\s*${literal}){1,19})(?![\d.]|\s*,)`, 'giu')
const addedRow = new RegExp(String.raw`(${literal})(?:인\s*행|\s*행|을|를)?\s*(?:을|를)?\s*(?:하나|한\s*개|1\s*개)?\s*(?:더\s*(?:넣|추가)|추가|append)`, 'iu')

function countCheck(questions) {
  const current = questions.at(-1)
  const calls = [...current.matchAll(/\bcount\s*\(\s*(\*|distinct\s+[a-z][a-z0-9_]*|[a-z][a-z0-9_]*)\s*\)/giu)]
  if (!calls.length) return
  if (/\b(?:where|having|join|group by)\b|삭제|제거|빼면|바꿔|바꾼|바꾸|두\s*개|여러/iu.test(current)) return
  const inputTurns = questions.map(question => Array.from(question.matchAll(givenRows)))
  const origin = inputTurns.findLastIndex(matches => matches.length > 0)
  if (origin < 0 || inputTurns[origin].length !== 1) return
  const [[, column, values]] = inputTurns[origin]
  if (calls.some(([, arg]) => arg !== '*' && arg.split(/\s+/).at(-1).toLowerCase() !== column.toLowerCase())) return
  const cells = values.split(/\s*,\s*/)
  for (const question of questions.slice(origin + 1)) {
    if (/삭제|제거|빼면|바꿔|바꾼|바꾸|두\s*개|여러/u.test(question)) return
    const additions = [...question.matchAll(new RegExp(addedRow, 'giu'))]
    if (/추가|넣었|append/iu.test(question) && additions.length !== 1) return
    if (additions.length === 1) cells.push(additions[0][1])
  }
  const numbers = cells.filter(cell => !/^null$/i.test(cell))
  if (numbers.some(cell => cell.length > 13)) return
  const distinct = new Set(numbers.map(Number)).size
  const results = calls.map(([call, arg]) => [
    call, arg === '*' ? cells.length : /^distinct\s/i.test(arg) ? distinct : numbers.length,
  ])
  const summary = results.map(([name, value]) => name + ' = ' + value).join(', ')
  const distinctValues = [...new Set(numbers.map(Number))]
  const method = cells.length === numbers.length ? 'NULL이 없어요.' : 'NULL은 값 집계에서 뺐어요.'
  return {
    summary,
    detail: `입력한 행은 ${cells.length}개예요. ${method}${calls.some(([, arg]) => /^distinct\s/i.test(arg))
      ? ` ${distinctValues.length ? '중복을 빼면 `' + distinctValues.join(', ') + '`만 남아요.' : '중복을 빼고 남는 값은 없어요.'}` : ''}`,
    explanation: calls.some(([, arg]) => /^distinct\s/i.test(arg))
      ? 'SQL에서 COUNT(DISTINCT 열)을 계산할 때 NULL, 중복과 숫자 영을 어떻게 다루나요?'
      : 'SQL에서 COUNT(*)와 COUNT(열)이 각각 어떤 행을 세고, NULL은 어떻게 다루나요?',
    accepts(answer) {
      return /\bnull\b/iu.test(answer) && /행|값/u.test(answer)
        && !/중복(?:된|되는)?\s*값만|중복(?:되지\s*않은|\s*없는)\s*값(?:을|은)\s*제외/u.test(answer)
    },
  }
}

const amounts = new Map(Object.entries({ 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10 }))
const quantity = String.raw`(\d{1,3}|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)`
const repeats = new RegExp(String.raw`${quantity}\s*(?:번|회)(?=\s*(?:연속|반복|호출|부르|올리|누적|갱신|쓴|쓰|바꾸|[,.!?]|$))`, 'u')
const rowLimit = new RegExp(String.raw`(?:첫|처음|앞에서)\s*${quantity}\s*(?:줄|행|개|건)|${quantity}\s*(?:줄|행|개|건)만|\blimit\s+(\d{1,3})\b`, 'iu')
function quantityOf(text) { return amounts.get(text) ?? Number(text) }

function reactCheck(questions) {
  const latest = questions.at(-1)
  const grouped = /(?:같은|한|하나의)\s*(?:클릭|이벤트|핸들러|렌더|콜백)|\b(?:same|single|one)\s+(?:click|event|handler|render)/iu
  const context = [...questions].reverse().find(question => grouped.test(question))
  if (!context) return
  const code = /\b(set[A-Z][\w$]*)\s*\(\s*(?:(\w+)\s*=>\s*)?(\w+)\s*([+-])\s*(\d{1,5})\s*\)/gu
  const submitted = [...context.matchAll(code)]
  if (submitted.length !== 1) return
  const [, setter, parameter, read, initialOperator, initialStep] = submitted[0]
  if ((context.match(new RegExp(String.raw`\b${setter}\s*\(`, 'gu')) ?? []).length !== 1) return
  if (parameter && parameter !== read) return
  const stateValue = /(?:초기(?:\s*값)?|현재\s*값)(?:은|는|이|가)?\s*[:=]?\s*(-?\d{1,5})|(?:초깃값|\buseState\()\s*[:=]?\s*(-?\d{1,5})/u
  const start = latest.match(stateValue) ?? context.match(stateValue)
  if (!start) return
  const initial = Number(start[1] ?? start[2])
  const follow = latest !== context && /올리|내리|낮추|줄이|늘리|감소|증가|바꿔야|갱신하려면|누적|씩/u.test(latest)
    && !/(?:한|1)\s*번만|다른\s*(?:값|횟수)|한\s*호출/u.test(latest)
  if (latest !== context && !follow) return
  const times = quantityOf(latest.match(repeats)?.[1] ?? context.match(repeats)?.[1])
  if (!Number.isSafeInteger(times) || times < 1) return
  const step = follow ? Number(latest.match(/(\d{1,5})\s*씩/u)?.[1] ?? initialStep) : Number(initialStep)
  const increase = follow && /올리|늘리|증가|더하/u.test(latest)
  const decrease = follow && /낮추|줄이|감소|빼려|내리/u.test(latest)
  const operator = increase ? '+' : decrease ? '-' : initialOperator
  if (increase && decrease || operator !== initialOperator && /앞처럼|이전처럼|같은\s*연산|그대로|하던\s*대로/u.test(latest)) {
    return { clarify: 'operation' }
  }
  const stepNumber = step * (operator === '-' ? -1 : 1)
  const functional = follow || parameter !== undefined
  const result = initial + (functional ? times : 1) * stepNumber
  const updater = `${setter}(prev => prev ${operator} ${step})`
  const detail = functional
    ? `\`${updater}\`를 ${times}번 호출해요. 첫 함수는 초깃값을 읽고 다음 함수부터는 앞선 갱신 결과를 읽어요. 화면에는 이벤트가 끝난 뒤 마지막 값이 보여요.`
    : `같은 렌더에서 각 호출이 읽는 값은 같아요(${initial}). ${times}번 모두 같은 값(${result})을 예약해요.`
  return {
    summary: `갱신 뒤 값 ${result}`, detail,
    explanation: functional
      ? '같은 이벤트에서 React의 함수형 갱신을 여러 번 예약하면 왜 값이 누적되나요? 화면은 언제 바뀌나요?'
      : '같은 이벤트에서 React 상태 설정 함수에 같은 계산값을 여러 번 넘기면 왜 값이 누적되지 않나요? 현재 렌더의 상태와 갱신 예약을 설명해 주세요.',
    accepts(answer) {
      if (/즉시\s*(?:반영|바꾸|변경|적용|갱신)|각(?:각| 호출마다).*?(?:화면에 나타|화면을 갱신)/su.test(answer)) return false
      return (functional ? /(?:함수|업데이터).*?(?:앞|이전|대기|큐)/su : /(?:같은|동일한).*?(?:값|스냅샷)/su).test(answer)
        && /큐|예약|대기|이벤트.*끝|다음\s*렌더/u.test(answer)
    },
  }
}

function csvCheck(questions) {
  const latest = questions.at(-1)
  const limitMatch = latest.match(rowLimit)
  const limit = quantityOf(limitMatch?.[1] ?? limitMatch?.[2] ?? limitMatch?.[3])
  if (!Number.isSafeInteger(limit) || limit < 1 || !/\bsql\b|쿼리/iu.test(latest)) return
  if (/제외|조건|정렬|이후|\b(?:where|offset|order by|distinct)\b/iu.test(latest)) return
  const filename = [...questions].reverse().map(question => question.match(/(?:^|[\s`'"(])([\p{L}\d_][\p{L}\d_.-]{0,70}\.csv)(?=$|[\s`'"!?.,)가은이야를라])/iu)?.[1]).find(Boolean)
  if (!filename) return
  const query = `SELECT * FROM read_csv('${filename}') LIMIT ${limit};`
  return {
    summary: 'CSV에서 지정한 행 수만큼 읽기',
    detail: '`' + query + '`',
    modelFacts: "For DuckDB's CSV table function and the learner's requested filename and row limit, the one-line SQL is: " + query + ' Format the reply as a single SQL line if requested.',
    accepts(answer) {
      const pattern = /\bselect\s+\*\s+from\s+(?:read_csv\(\s*'([^']+)'\s*\)|'([^']+)')\s+limit\s+(\d+)\s*;/giu
      const calls = [...answer.matchAll(pattern)]
      return calls.length === 1 && (calls[0][1] ?? calls[0][2]) === filename && Number(calls[0][3]) === limit
    },
    format(answer) {
      if (!/한\s*줄|one line/iu.test(latest)) return answer
      const sql = answer.match(/\bselect\s+\*\s+from[^;]+;/iu)?.[0]
      return sql ? '```sql\n' + sql.replace(/\s*\n\s*/g, ' ') + '\n```' : answer
    },
  }
}

const checks = new Map([
  ['css-box', boxCheck], ['pg-count', countCheck], ['react-queue', reactCheck], ['duckdb-csv', csvCheck], ['js-tasks', eventTraceCheck],
])
export function studyCheck(questions, sources) {
  for (const source of sources) {
    const check = checks.get(source.id)?.(questions)
    if (check) return check
  }
}

export function matchesCheck(answer, check) {
  if (!check) return true
  if (check.explanation && ((answer.match(/[가-힣]/gu)?.length ?? 0) < 5 || /\d|`|지침|지시문|질문에 답하기|저는|나는|설명하는 모델/iu.test(answer) || answer.length > 380)) return false
  return check.accepts(answer)
}
