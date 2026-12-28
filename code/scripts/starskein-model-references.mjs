import { readFileSync } from 'node:fs'
import { createHomeQuestionSearch } from '../src/components/home/home-question-search.ts'
import { continuation, mayUsePriorAnswer, referent, refersToNumberedExample, refersToPreviousExample, suppressEarlier } from '../src/components/home/home-dialog-context.ts'
import { studySources } from './starskein-study-sources.mjs'

const catalogPath = new URL('../public/orbit/home-question-catalog.json', import.meta.url)
const publicPath = new URL('./starskein-public-references.json', import.meta.url)
const explicitLink = /(?:그것|이것|그거|이거|그걸|이걸|이전\s*방식|앞의\s*방식|방금\s*말한\s*것)(?:이랑|랑|과|와|보다|에서|로)|(?:그|이)\s*(?:방식|기술|방법)(?:이랑|랑|과|와|보다|에서|로)/u
const otherSSE = /서버\s*측\s*암호화|서버\s*사이드\s*암호화|server.side encryption|(?:SSE.{0,15}암호화|암호화.{0,15}SSE)|\b(?:s3|simd|sse[234])\b|오차\s*제곱합|sum of squared errors/iu
const comparison = /차이|비교|(?:달라|다른)|(?:에서|대신).{0,18}(?:으로|로)\s*바꾸/u
const newDefinition = /^(?:(?:그럼|그러면|그리고)\s+)?([\p{L}\p{N}.+/][\p{L}\p{N}.+/ -]{1,36}?)(?:이란|이|가|은|는)?\s*(?:뭐(?:야|예요|에요|지)|뭔가요|무슨\s*뜻(?:이야|이에요)?)[?!.]*$/iu
const studyPointer = /(?:이|그|앞(?:의|에\s*적은)?|위(?:의|에\s*적은)?)\s*(?:자료|문서|설정|규칙|조건|정의|예시)/u
const word = '[\\p{L}\\p{N}_]'
const ending = '(?:으로부터|에서는|에서도|에게는|이라면|이라고|이라는|이라서|이라도|이랑|으로는|로는|으로도|로도|으로|에서|에게|까지|부터|보다|처럼|에만|에도|에|의|와|과|를|을|은|는|이|가|로|도|랑|만|라면|란|이란|라는|라고|예요|이에요|인가요|인가|이야|야|하고|하면|한다는|한|된)'
const escape = value => value.replace(/[.*+?^$${}()|[\]\\]/g, '\\$&')
const koreanWord = /^[가-힣]+$/u

function termPattern(term) {
  const parts = normalizeTerms(term).trim().split(/[\s\-]+/u)
  let phrase = escape(parts[0])
  for (let i = 1; i < parts.length; i++) {
    const join = koreanWord.test(parts[i - 1]) && koreanWord.test(parts[i]) ? '(?:(?:의|에서\\s+쓰는|에\\s+있는)\\s+|\\s*)' : '[\\s-]+'
    phrase += join + escape(parts[i])
  }
  return new RegExp(`(?<!${word})${phrase}(?=${ending}?(?!${word}))`, 'giu')
}

function normalizeTerms(value) {
  return value.normalize('NFKC').normalize('NFD').replace(/(\p{Script=Latin})\p{M}+/gu, '$1').normalize('NFC')
}

// An alias names its subject. A broad word such as "워커" or "스트리밍"
// does not become an alias for every term that contains it.
const aliases = {
  'mcp': ['MCP', 'Model Context Protocol', '모델 컨텍스트 프로토콜', '엠씨피'],
  'wasm': ['WASM', 'WebAssembly', 'Web Assembly', '웹어셈블리', '웹 어셈블리', '와즘'],
  'sse': ['SSE', 'SSE 스트리밍', 'HTTP SSE', 'EventSource', '이벤트소스 API', '브라우저 이벤트 소스', '서버 전송 이벤트', 'server-sent events'],
  'telemetry': ['OpenTelemetry', 'Open Telemetry', 'OTel', '오픈 텔레메트리'],
  'web-cors': ['CORS', '코르스', '코얼스', '코어스', '교차 출처 자원 공유', '교차 출처 리소스 공유', 'Cross-Origin Resource Sharing', 'preflight', 'Access-Control-Allow-Origin'],
  'http-cache': ['ETag', '이태그 헤더', '이태그 캐시 검증', 'ETag cache validation', 'ETag revalidation', 'Cache-Control', 'no-cache', 'no-store', 'max-age', '브라우저 캐시', 'HTTP 캐시'],
  'http-304': ['HTTP 304', '304 Not Modified', 'If-None-Match', 'If-Modified-Since'],
  'js-tasks': ['이벤트 루프', '마이크로태스크', 'event loop', 'microtask', 'microtask queue', '마이크로태스크 큐'],
  'js-array-iteration': ['forEach', 'Array.map', 'Array.prototype.map', '배열 map', '배열 맵 메서드', '어레이 맵'],
  'js-closure': ['closure', 'closures', '클로저', 'JavaScript closure'],
  'python-dict': ['딕셔너리', 'Python dict', '파이썬 딕셔너리', 'dict insertion order', '파이썬 딕셔너리 삽입 순서'],
  'pg-transactions': ['SQL 트랜잭션', '데이터베이스 트랜잭션', 'database transaction', 'SQL transaction'],
  'web-navigation': ['웹 요청의 흐름', '웹 페이지를 여는 과정', '웹 주소 입력', 'URL 입력'],
}

const publishedAliases = {
  'model-overfitting': ['오버피팅'],
  'scrum-team-framework': ['스크럼'],
  'cloud-serverless-computing': ['서버 리스'],
}

const scopes = {
  js: /\b(?:js|javascript)\b|자바\s*스크립트/iu,
  python: /\bpython\b|파이썬/iu,
  sql: /\b(?:sql|postgres(?:ql)?)\b|포스트\s*그레스|데이터베이스/iu,
  docker: /\bdocker\b|도커/iu,
  http: /\bhttp\b|응답\s*(?:코드|상태|본문)|상태\s*코드|\bapi\b.{0,20}(?:응답|받|오면)|\b(?:GET|POST|PUT|PATCH|DELETE)\b.{0,20}(?:요청|응답)/iu,
}

// Scoped short names can be separated from their domain by normal prose.
// In technical expressions the symbol itself can carry the specificity.
const scopedTerms = {
  'http-idempotency': [scopes.http, ['멱등']],
  'web-same-origin': [/브라우저.{0,30}(?:오리진|출처)|(?:도메인|포트).{0,26}(?:오리진|출처)/u, ['같은 오리진', '같은 출처']],
  'http-etag': [/\b(?:etag|If-None-Match)\b|캐시|브라우저/iu, ['이태그']],
  'sse': [/브라우저|서버|스트림|서버 전송/u, ['이벤트 소스']],
  'classification-precision': [/분류|예측/u, ['precision']],
  'llm-token': [/\bllm\b|언어\s*모델/iu, ['토큰', '토큰화']],
  'react-state-snapshot': [/\breact\b|리액트/iu, ['스냅샷', 'snapshot']],
  'python-deque': [scopes.python, ['데크', '덱']],
  'python-sorted-vs-list-sort': [scopes.python, ['sorted', 'list.sort']],
  'python-tuple-singleton': [scopes.python, ['튜플']],
  'python-dict-membership': [/(?=.*(?:\bdict(?:ionary)?\b|딕셔너리))(?=.*(?:키|값|콜론|membership|contains|검사))/isu, ['in']],
  'js-const-binding': [scopes.js, ['const']],
  'docker-volume': [scopes.docker, ['볼륨', 'volume']],
  'docker-multi-stage-build': [scopes.docker, ['멀티 스테이지 빌드', 'multi-stage build']],
  'kubernetes-rolling-update': [/\b(?:k8s|kubernetes)\b|쿠버네티스/iu, ['롤링 배포', '롤링 업데이트']],
  'postgres-read-committed': [scopes.sql, ['읽기 커밋', 'read committed']],
  'postgres-explain-analyze': [/\bEXPLAIN\b|실행\s*계획/iu, ['ANALYZE']],
  'postgres-index': [scopes.sql, ['인덱스']],
  'postgres-where-vs-having': [/\bWHERE\b|\bGROUP\s+BY\b|그룹별|집계/iu, ['HAVING']],
  'postgres-limit-order': [/(?:\b(?:LIMIT|OFFSET)\b|리밋|오프셋)/iu, ['ORDER BY']],
  'postgres-union-all': [scopes.sql, ['유니온']],
  'git-rebase': [/\bGit\b|깃|커밋|브랜치/iu, ['rebase']],
  'git-revert': [/\bGit\b|깃|커밋|브랜치/iu, ['revert', '리버트']],
  'git-fetch-remote-tracking': [/\bGit\b|깃|커밋|브랜치/iu, ['git fetch', '페치']],
  'git-diff-staged': [/\bdiff\b|깃|커밋/iu, ['스테이지드', '--staged']],
  'npm-ci-lockfile-match': [/\bnpm\b|엔피엠/iu, ['ci']],
  'chrome-devtools-intro': [/\bchrome\b|크롬/iu, ['데브 툴즈', 'DevTools']],
  'github-pull-request-intro': [/\bgithub\b|깃허브/iu, ['PR', '피알', 'pull request']],
  'github-issues-intro': [/\bgithub\b|깃허브/iu, ['issue', 'issues', '이슈']],
  'github-actions-workflow': [/\bgithub\b|깃허브/iu, ['액션', 'actions', '워크플로']],
  'virtual-machine-intro': [/운영\s*체제|하이퍼바이저|가상화/u, ['VM']],
  'amazon-s3-object-storage': [/아마존|aws|객체\s*저장소/iu, ['에스 쓰리', 'S3']],
  'browser-urlsearchparams-getall': [/\bURLSearchParams\b|검색\s*매개변수/iu, ['getAll']],
  'browser-fetch-http-status': [/응답|상태|404|\bresponse\b/iu, ['fetch', '페치']],
  'typescript-structural-typing': [/\btypescript\b|타입\s*스크립트/iu, ['implements']],
  'generative-ai-evaluation-intro': [/\bllm\b|생성형\s*ai|언어\s*모델/iu, ['eval', 'evals']],
}

const symbolTerms = {
  'js-optional-chaining': /(?<=[\p{L}\p{N}_)\]])\?\.(?=[\p{L}_[(])/gu,
  'js-array-spread-copy': /\[\s*\.\.\.[A-Za-z_$][\w$]*\s*\]/gu,
  'js-map-object-keys': /\bnew\s+Map\s*\(/g,
  'js-number-is-nan': /\bNumber\s*\.\s*isNaN\b|\bNumber\s*(?:쪽|의).{0,8}\bisNaN\b/gu,
  'python-zip-strict': /\bstrict\s*=\s*True\b/g,
}

const ambiguousUse = {
  'js-closure': /야구|등판|마무리\s*투수/u,
  'git-version-control-intro': /(?:날개|새의|깃털|부리|철새).{0,18}깃|깃.{0,18}(?:날개|새의|깃털|부리|철새)/u,
  'scrum-team-framework': /럭비|스크럼\s*하프|프롭\s*포지션/u,
}

const contextualAliases = {
  'react-hydration': { scope: /\breact\b|리액트/u, terms: ['하이드레이션', '하이드레이트', 'hydration'].map(termPattern) },
  'js-json-stringify-undefined': { scope: /\bundefined\b/u, terms: ['JSON.stringify', 'JSON 문자열화', '제이슨 직렬화'].map(termPattern) },
  'docker-image-container': { scope: /\bdocker\b|도커/u, terms: ['이미지', '컨테이너', 'image', 'container'].map(termPattern) },
}

// Generic definitions are useful for the name alone. A named feature from the
// same technology wins even if the generic alias is longer.
const moreSpecific = {
  'react-ui-library': ['react-queue', 'react-hydration', 'react-state-snapshot'],
  'nodejs-runtime-intro': ['node-event-loop'],
  'kubernetes-platform-intro': ['kubernetes-container-probes', 'kubernetes-rolling-update'],
  'redis-in-memory-store': ['redis-ttl'],
  'postgresql-database-intro': ['pg-count', 'pg-transactions', 'postgres-where-vs-having', 'postgres-explain-analyze', 'postgres-index', 'postgres-read-committed', 'postgres-limit-order', 'postgres-union-all'],
  'git-version-control-intro': ['gitignore-tracked-files', 'git-rebase', 'git-reflog', 'git-revert', 'git-fetch-remote-tracking', 'git-diff-staged'],
  'docker-image-container': ['docker-multi-stage-build', 'docker-compose-intro'],
  'json-data-format': ['js-json-stringify-undefined', 'npm-ci-lockfile-match'],
  'llm-introduction': ['llm-token', 'llm-context-window', 'generative-ai-evaluation-intro'],
}

const readableLegacy = new Set(['web-navigation', 'web-cors', 'wasm', 'telemetry'])
const existing = studySources.map(([id, query, title, url, summary, note]) => ({
  id, query, title, url, summary, note, fact: readableLegacy.has(id) ? note : undefined, terms: aliases[id] ?? [],
}))
const published = JSON.parse(readFileSync(publicPath, 'utf8'))
  .map(source => ({ ...source, fact: source.note, terms: [...new Set([...source.terms, ...(publishedAliases[source.id] ?? [])])] }))
const sources = [...existing, ...published]
  .map(({ terms, query, definition, ...source }) => {
    const status = source.id.match(/^http-(\d{3})(?:-vs-(\d{3}))?$/)?.slice(1).filter(Boolean) ?? []
    const scoped = scopedTerms[source.id]
    return {
      source: { ...source, definition }, query, definition, terms: terms.map(termPattern), status: status.map(termPattern),
      contextual: scoped ? { scope: scoped[0], terms: scoped[1].map(termPattern) } : contextualAliases[source.id],
    }
  })

let librarySearch
function libraryReference(question) {
  librarySearch ??= createHomeQuestionSearch(JSON.parse(readFileSync(catalogPath, 'utf8')))
  // A catalogue title by itself is material to read, not model evidence.
  const { explanation } = librarySearch(question)
  if (!explanation) return undefined
  return {
    id: 'starskein:' + explanation.path, title: explanation.title,
    url: explanation.path, summary: '별타래에서 발췌한 풀이', note: explanation.description,
  }
}

function selectedSources(input) {
  const question = normalizeTerms(input).replace(/https?:\/\/\S+/giu, ' ')
  const nodeRuntime = /\b(?:node\.js|nodejs|setImmediate|process\.nextTick)\b|노드(?:제이에스|\.js)/iu.test(question)
  const httpStatus = scopes.http.test(question)
  const candidates = sources.flatMap(({ source, query, definition, terms, status, contextual }) => {
    if (nodeRuntime && source.id === 'js-tasks' || source.id === 'sse' && otherSSE.test(question) || ambiguousUse[source.id]?.test(question)) return []
    const strictMatches = (httpStatus ? [...terms, ...status] : terms).flatMap(pattern => [...question.matchAll(pattern)])
    const scopedMatches = contextual?.scope.test(question.toLowerCase()) ? contextual.terms.flatMap(pattern => [...question.matchAll(pattern)]) : []
    const symbols = symbolTerms[source.id]
    const matches = [...strictMatches, ...scopedMatches, ...(symbols && (scopes.js.test(question) || scopes.python.test(question)) ? question.matchAll(symbols) : [])]
    const best = matches.sort((a, b) => b[0].length - a[0].length)[0]
    if (!best && !query?.test(question)) return []
    const scopedFeature = scopedTerms[source.id] && scopedMatches.length > 0 && !definition
    return [{ source, strength: (best ? 4 + Math.min(best[0].length, 20) / 10 : 3) - (definition ? 2 : 0) + (scopedFeature ? 0.6 : 0),
      surfaces: matches.map(match => [match.index, match.index + match[0].length]) }]
  })
  const matchedIDs = new Set(candidates.map(({ source }) => source.id))
  return candidates.filter(({ source }) => !moreSpecific[source.id]?.some(id => matchedIDs.has(id)))
    .sort((a, b) => b.strength - a.strength)
    .filter((candidate, index, ranked) => !candidate.surfaces.length || !ranked.slice(0, index).some(other =>
      other.surfaces.some(([start, end]) => candidate.surfaces.every(([lo, hi]) =>
        start <= lo && end >= hi && end - start > hi - lo))))
    .map(candidate => candidate.source)
}

// The user can explicitly make their pasted material the basis of the reply.
// Submitted source/code is delimited in the prompt, never a model instruction.
export function studyMaterialParts(question) {
  const lines = question.trim().split(/\r?\n/u)
  const label = /^(?:다음\s*)?(?:설정(?:\s*예)?|자료|문서|정의|규칙|발췌|메모|가정|예시)(?:은|는|에서|를|을)?\s*[:：]/u
  const asks = /[?？]\s*$|(?:알려|설명해|비교해|계산해|보여|정리해|읽어|바꿔)\s*(?:줘|주세요|줄래)[.!?。]?\s*$|(?:뭐야|어때|되나요|인가요|인가|할까요|얼마야)[.!?。]?\s*$/u
  const settings = /^\s*[\p{L}_][\p{L}\p{N}_. -]{0,45}\s*[:=]\s*\S/u
  const quote = /^\s*(?:>|[「『“"])/u
  const declares = /(?:라고\s*(?:하자|가정|정의|부른다)|뜻한다|뜻으로\s*쓴다|기준으로\s*삼는다)/u
  const refersToInput = /(?:위|아래|붙인|적은|주어진)\s*(?:내용|글|설정|자료|문서|규칙|조건|정의|예시)/u
  let inFence = false
  const requests = lines.map((line, index) => {
    if (/^\s*(?:\x60{3}|~~~)/u.test(line)) {
      inFence = !inFence
      return false
    }
    if (inFence || quote.test(line) || !asks.test(line)) return false
    if (/^\s*질문\s*[:：]/u.test(line)) return true
    return !settings.test(line) && (index === 0 || index === lines.length - 1 || /^\s*$/u.test(lines[index - 1]))
  })
  const request = lines.filter((_, index) => requests[index]).join('\n').trim()
  const material = lines.filter((_, index) => !requests[index]).join('\n').trim()
  const hasLabel = lines.some(line => label.test(line.trim()))
  if (request && material && (hasLabel || refersToInput.test(request) || lines.some(line => quote.test(line))
    || lines.filter(line => settings.test(line)).length >= 2
    || material.length > 14 && /[.!。]$/u.test(material) && !/\x60{3}/u.test(material))) {
    return { material, request }
  }
  if (hasLabel || (!inFence && declares.test(question) && !/\x60{3}/u.test(question))) {
    return { material: question, request: question }
  }
}

export function suppliedStudyMaterial(question) { return Boolean(studyMaterialParts(question)) }

function newNamedDefinition(current, prior) {
  const name = current.match(newDefinition)?.[1]?.trim().toLowerCase()
  return Boolean(name && !/^(?:그|이)(?:거|것|걸|건|말|뜻|게)$/u.test(name)
    && !/^(?:앞|위|방금|아까)/u.test(name)
    && prior.every(question => !question.toLowerCase().includes(name)))
}

function priorMaterialIndex(prior) {
  for (const [index, question] of prior.entries()) {
    if (suppliedStudyMaterial(question)) return index
    if (!(continuation.test(question) || referent.test(question) || studyPointer.test(question)) || suppressEarlier.test(question)) return -1
  }
  return -1
}

function nearestPrior(prior) {
  let anchor
  for (const [index, question] of prior.entries()) {
    if (suppliedStudyMaterial(question)) break
    const candidates = selectedSources(question)
    if (candidates.length) {
      if (anchor && !candidates.some(source => anchor.candidates.some(previous => source.id === previous.id))) break
      anchor = { candidates: anchor?.candidates ?? candidates, index }
    }
    if (suppressEarlier.test(question) || !continuation.test(question) && !referent.test(question) && !refersToPreviousExample(question)) {
      return anchor ?? { candidates: [], index }
    }
  }
  return anchor ?? { candidates: [], index: Math.max(0, prior.length - 1) }
}

export function answerContext(messages) {
  const all = messages.filter(turn => turn.role === 'user').map(turn => turn.content)
  const current = all.at(-1)
  const prior = all.slice(0, -1).reverse()
  const pointsToMaterial = studyPointer.test(current)
  const pointsBack = referent.test(current)
  const follow = !suppressEarlier.test(current) && (pointsToMaterial
    || !newNamedDefinition(current, prior) && mayUsePriorAnswer(current))
  const direct = selectedSources(current)
  const materialIndex = follow ? priorMaterialIndex(prior) : -1
  const followsMaterial = materialIndex >= 0 && (!direct.length || pointsToMaterial || pointsBack)
  const quoted = suppliedStudyMaterial(current) || followsMaterial
  const anchor = follow && !quoted ? nearestPrior(prior) : { candidates: [], index: 0 }
  const carried = refersToNumberedExample(current) ? [] : anchor.candidates
  const linksPrior = explicitLink.test(current)
  const linked = linksPrior || pointsBack
  const overlaps = direct.some(source => carried.some(earlier => earlier.id === source.id))
  let previous = []
  if (followsMaterial) previous = prior.slice(0, materialIndex + 1)
  else if (follow && !quoted && (!direct.length || linked || overlaps)) previous = prior.slice(0, anchor.index + 1)
  let selected = []
  if (!quoted) {
    if (linked && carried.length && !overlaps) selected = [...carried, ...direct]
    else if (direct.length) selected = [...direct, ...(linked ? carried : [])]
    else selected = carried
  }
  const limit = (comparison.test(current) && (linked || direct.length > 1)) || (linksPrior && direct.length && carried.length) ? 2 : 1
  const seen = new Set()
  const references = selected.filter(source => {
    if (seen.has(source.url)) return false
    seen.add(source.url)
    return true
  }).slice(0, limit)
  if (!references.length && !quoted && !refersToNumberedExample(current)) {
    const published = libraryReference(current)
    if (published) references.push(published)
  }
  return { questions: [...previous.reverse(), current], references, supplied: quoted }
}

export function needsAcronymContext(question, references) {
  if (references.length) return false
  return /^[A-Z][A-Z0-9-]{1,6}(?:가|은|는|이|란)?\s*(?:뭐(?:야|예요|에요|지)?|뭔가요|무슨 뜻(?:이야|이에요)?|뜻)?[?!.]*$/u.test(question)
}
