import { notes } from './notes.js';

export const basePath = new URL('./', import.meta.url).pathname;
let root = basePath;
export const siteName = '별타래 공개 체험판';
export const pageTitle = (question) => question ? question + ' · ' + siteName : siteName;
const path = (value = '') => {
  if (root === '/') return root + value;
  const [pathname, hash] = value.split('#');
  const target = (root + pathname).replace(/\/$/, '');
  return hash === undefined ? target : target + '#' + hash;
};
const art = Object.fromEntries(
  ['companion-read', 'loop-discovery', 'loop-focus', 'loop-success',
    'hero', 'icon-tail', 'objects', 'portrait', 'sky'].map(
    (name) => [name, 'assets/' + name + '.webp'],
  ),
);
export const topics = {
  rag: {
    name: 'RAG', description: 'AI가 어떤 자료를 참고했는지 살펴봐요',
    source: 'AWS · RAG의 작동 방식',
    url: 'https://aws.amazon.com/ko/what-is/retrieval-augmented-generation/',
    questions: [
      { id: 'intro', text: 'RAG가 뭐야?', aliases: ['rag', '검색 증강 생성', 'retrieval augmented generation', 'what is rag', 'rag가 뭔가요', 'rag란', 'rag란 무엇인가요', 'rag가 뭔데', 'rag가 뭐예요', 'rag가 무엇인가요', 'rag는 무엇인가요', 'rag 설명해 줘'] },
      { id: 'update', text: '문서가 바뀌면 AI도 다시 학습시켜야 해?', aliases: ['rag 문서 갱신', 'rag 문서 업데이트', 'rag 다시 학습', '문서가 바뀌면 모델을 다시 학습시켜야 하나요', 'rag reindex', 'rag retraining'] },
    ],
  },
  cache: {
    name: '캐시', description: '같은 요청을 두 번 보내 봐요',
    source: 'MDN · HTTP 캐싱',
    url: 'https://developer.mozilla.org/ko/docs/Web/HTTP/Guides/Caching',
    questions: [
      { id: 'intro', text: '캐시는 왜 빨라?', aliases: ['캐시', '캐싱', 'http 캐시', 'cache', 'caching', 'http cache', 'what is cache', '캐시가 뭐야', '캐시가 왜 빨라', '캐시는 왜 빠른가요', '캐시란', '캐시가 뭔가요', 'why is caching fast'] },
      { id: 'expiry', text: '원본이 바뀌었는데 왜 옛 값이 보여?', aliases: ['캐시 만료', '캐시 옛 값', '캐시 원본 수정', 'cache expiry', 'cache expiration', '캐시 때문에 이전 값이 보이는 이유'] },
    ],
  },
  git: {
    name: 'Git 브랜치', description: '커밋을 추가하고 변화를 살펴봐요',
    source: 'Pro Git · 브랜치란 무엇인가',
    url: 'https://git-scm.com/book/ko/v2/Git-브랜치-브랜치란-무엇인가',
    questions: [
      { id: 'intro', text: 'Git 브랜치는 어떻게 나뉘어?', aliases: ['git', 'git 브랜치', '브랜치', 'git branch', 'branch', 'what is a git branch', '깃 브랜치', '깃 브랜치란', 'git 브랜치가 뭐야', '브랜치는 어떻게 나뉘어', '브랜치란', 'git 브랜치란'] },
      { id: 'main', text: 'feature에서 커밋하면 main도 움직여?', aliases: ['feature 커밋 main', 'git main 이동', 'git head', 'feature에서 커밋하면 main도 바뀌어', 'does committing to feature move main'] },
    ],
  },
};

const topicIds = Object.keys(topics);
const storageKey = 'orbit.observe.stars.v1';
const questionFor = (topic, id) => topics[topic]?.questions.find((question) => question.id === id);
const normalize = (query) => query.normalize('NFKC').toLowerCase().trim()
  .replace(/[?!.,·]/g, '').replace(/-/g, ' ').replace(/\s+/g, ' ');
const definitions = {
  rag: /^(rag|검색 증강 생성)(가|은|는|이)? ?(뭐야|뭐에요|뭐예요|뭔가요|무엇인가요|어떻게 작동해요?|설명해 ?줘|알려 ?줘)$/,
  cache: /^(캐시|캐싱)(가|은|는|이)? ?(뭐야|뭐에요|뭐예요|뭔가요|무엇인가요|왜 빨라요?|왜 빠른가요|설명해 ?줘|알려 ?줘)$/,
  git: /^(git |깃 )?브랜치(가|은|는|이)? ?(뭐야|뭐에요|뭐예요|뭔가요|무엇인가요|어떻게 나뉘어요?|설명해 ?줘|알려 ?줘)$/,
};
const signals = {
  rag: /\brag\b|검색\s*증강|retrieval/iu,
  cache: /캐시|캐싱|\bcach(?:e|ing)\b/iu,
  git: /\bgit\b|브랜치|\bbranch\b|\bfeature\b/iu,
};

function findQuestion(query) {
  const text = normalize(query);
  const matches = topicIds.filter((topic) => signals[topic].test(text));
  if (matches.length > 1) return { candidates: matches };
  for (const topic of topicIds) {
    const question = topics[topic].questions.find(
      (item) => [item.text, ...item.aliases].some((alias) => normalize(alias) === text),
    );
    if (question) return { topic, question: question.id };
    if (definitions[topic].test(text)) return { topic, question: 'intro' };
  }
  return { candidates: matches };
}

const documents = {
  before: '개발 서버를 시작하려면 npm run dev를 실행하세요.',
  after: '개발 서버를 시작하려면 pnpm dev를 실행하세요.',
};

function searchProject(version) {
  const index = [
    { title: 'README.md · 실행', text: documents[version], terms: ['프로젝트', '실행', '시작'] },
    { title: 'README.md · 테스트', text: '테스트 모음은 npm test로 실행하세요.', terms: ['테스트', '실행'] },
    { title: 'CONTRIBUTING.md · 변경 제출', text: '변경 사항은 별도 브랜치에 커밋하세요.', terms: ['변경', '브랜치'] },
  ];
  const query = '이 프로젝트 어떻게 실행해?';
  const ranked = index.map((entry) => ({
    ...entry, score: entry.terms.filter((term) => query.includes(term)).length,
  })).sort((left, right) => right.score - left.score);
  const selected = ranked[0];
  const command = selected.text.match(/(?:npm run|pnpm) dev/)[0];
  return { ...selected, command, query, document: documents[version] };
}

function initialState(topic) {
  if (topic === 'rag') return { document: 'before', indexed: 'before' };
  if (topic === 'cache') return { origin: 'before', stored: null, fresh: false, requests: 0, result: 'idle' };
  return { commits: 0 };
}

function changeState(topic, state, action) {
  if (topic === 'rag') {
    if (action === 'before' || action === 'after') return { ...state, document: action };
    if (action === 'index') return { ...state, indexed: state.document };
  }
  if (topic === 'cache') {
    if (action === 'edit') return { ...state, origin: 'after' };
    if (action === 'expire' && state.stored !== null) return { ...state, fresh: false };
    if (action === 'request') {
      if (state.fresh) return { ...state, result: 'cache' };
      return { ...state, stored: state.origin, fresh: true, requests: state.requests + 1, result: 'server' };
    }
  }
  if (topic === 'git' && action === 'commit') return { commits: state.commits + 1 };
  return state;
}

function trustedState(topic, state) {
  if (!state || typeof state !== 'object') return null;
  const version = (value) => value === 'before' || value === 'after';
  const count = (value) => Number.isSafeInteger(value) && value >= 0;
  if (topic === 'rag' && version(state.document) && version(state.indexed)) {
    return { document: state.document, indexed: state.indexed };
  }
  if (topic === 'cache' && version(state.origin) && (state.stored === null || version(state.stored)) &&
      typeof state.fresh === 'boolean' && count(state.requests) && ['idle', 'server', 'cache'].includes(state.result) &&
      (state.stored !== null || (!state.fresh && state.requests === 0 && state.result === 'idle'))) {
    const { origin, stored, fresh, requests, result } = state;
    return { origin, stored, fresh, requests, result };
  }
  if (topic === 'git' && count(state.commits)) return { commits: state.commits };
  return null;
}

function storedEntries(raw) {
  const entries = JSON.parse(raw ?? '[]');
  if (!Array.isArray(entries)) throw new TypeError('Invalid stars');
  const unique = new Map();
  for (const entry of entries) {
    if (!entry || !topicIds.includes(entry.topic) || !questionFor(entry.topic, entry.question)) continue;
    const state = trustedState(entry.topic, entry.state);
    if (state) unique.set(entry.topic + '/' + entry.question, { topic: entry.topic, question: entry.question, state });
  }
  return [...unique.values()];
}

function updateEntry(entries, topic, question, state) {
  return storedEntries(JSON.stringify([...entries, { topic, question, state }]));
}


let app;
let announcement;
const icons = {
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  chevron: '<path d="m9 5 7 7-7 7"/>',
  back: '<path d="m15 5-7 7 7 7"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/>',
  external: '<path d="M12 5H5v14h14v-7M14 4h6v6m0-6-9 9"/>',
  star: '<path d="m12 3 2.8 5.8 6.4.9-4.6 4.5 1.1 6.4-5.7-3-5.7 3 1.1-6.4-4.6-4.5 6.4-.9Z"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  file: '<path d="M5 3h9l5 5v13H5zM14 3v6h5M8 13h8m-8 4h8"/>',
};
const glyph = (name) => '<svg class="glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[name] + '</svg>';
const escape = (text) => String(text).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const picture = (name, cssClass = '') => '<img class="' + cssClass + '" src="' + path(art[name]) + '" alt="">';
const sprite = (topic, cssClass = '') => '<span class="sprite ' + topic + ' ' + cssClass + '" aria-hidden="true">' + picture('objects') + '</span>';
export const questionPath = (topic, question) => 'learn/' + topic + '/' + question + '/';
const answerURL = (topic, question, saved = false) => saved
  ? path('private/#learn/' + topic + '/' + question + '/saved')
  : path(questionPath(topic, question));
const currentTopic = (value) => topicIds.includes(value) ? value : null;
const title = (value) => '<h1 tabindex="-1" id="content">' + escape(value) + '</h1>';
const nav = { home: '홈', map: '개념 지도', stars: '내 별자리' };
const wave = '<svg class="wave" viewBox="0 0 1536 54" preserveAspectRatio="none" aria-hidden="true"><path d="M0 21C188 -25 344 39 514 48S774 11 942 22s220 44 373 7c89-21 144-17 221-7v32H0Z"/></svg>';

let view;
let state;
let previous;
let face = 'focus';
let draft = '';
let evidenceOpen = false;
let notice = '';
let removal = null;

function header(page, answer = false) {
  const active = page === 'learn' ? 'home' : page;
  return '<header class="topbar dark ' + (answer ? 'answer-top' : '') + '">' +
    '<a class="brand" href="' + path() + '" aria-label="별타래 홈">' + picture('icon-tail') + '<span>별타래</span></a>' +
    (answer ? picture('sky', 'scene-art answer-sky') + picture(faceArt[face], 'answer-flight') : '') +
    '<nav class="nav" aria-label="주 메뉴">' + Object.entries(nav).map(([key, label]) =>
      '<a' + (key === 'stars' ? ' data-js' : '') + ' href="' + path(key === 'stars' ? 'private/#stars' : key === 'home' ? '' : '#map') + '"' + (active === key ? ' aria-current="' + (answer ? 'location' : 'page') + '"' : '') + '>' + label + '</a>',
    ).join('') + '</nav></header>';
}

function home() {
  return '<div class="hero dark">' + '<picture><source media="(max-width: 600px)" srcset="' + path(art.portrait) + '">' + picture('hero', 'scene-art hero-art') + '</picture>' + header('home') +
    '<main class="hero-content">' + title('오늘은 뭐가 궁금해요?') +
    '<form data-js class="search" id="search" role="search"><label>' + glyph('search') +
    '<span class="sr-only">기술 이름이나 질문</span><input type="search" name="question" aria-describedby="search-scope" placeholder="기술 이름이나 질문을 입력하세요" maxlength="180" autocomplete="off" value="' + escape(draft) + '" required></label>' +
    '<button aria-label="검색">' + glyph('arrow') + '</button></form>' +
    '<p id="search-scope" class="search-scope">RAG, 캐시, Git 브랜치의 예시 질문 6개를 찾을 수 있어요. 답변은 미리 준비해 뒀어요.</p>' +
    '<div id="search-results" class="search-results" hidden></div></main>' + wave + '</div>' +
    '<section class="home-activities" aria-labelledby="activities"><div class="section-head"><h2 id="activities">바로 해보는 실험</h2>' +
    '<a class="text-link" href="' + path('#map') + '">모든 개념 보기 ' + glyph('chevron') + '</a></div>' +
    '<div class="activity-grid">' + topicIds.map((topic) => {
      const item = topics[topic];
      return '<a class="activity" href="' + answerURL(topic, 'intro') + '">' + sprite(topic, 'activity-art') +
        '<div class="activity-copy"><strong class="activity-title">' + item.questions[0].text +
        '<span class="activity-arrow desktop-arrow">' + glyph('arrow') + '</span></strong><p>' + item.description + '</p></div>' +
        '<span class="activity-arrow mobile-arrow">' + glyph('arrow') + '</span></a>';
    }).join('') + '</div></section>' +
    (root === '/' ? '' : '<p class="site-storage-note">다른 주소에 저장한 조건은 저장할 때 쓴 브라우저에서 그 주소를 다시 열면 내 별자리에서 확인할 수 있어요. 실험 조건은 주소마다 따로 저장돼요.</p>') +
    '<section class="question-index" id="map" aria-labelledby="question-index"><h2 id="question-index">예시 질문</h2><ul>' +
    topicIds.flatMap((topic) => topics[topic].questions.map((question) =>
      '<li><a href="' + answerURL(topic, question.id) + '">' + escape(question.text) + '</a></li>',
    )).join('') + '</ul></section>';
}

function route() {
  const localPath = location.pathname.slice(root.length).replace(/\/?index\.html$/, '/');
  const legacy = location.hash.slice(1);
  const [page, topic, question, mode] = (legacy || localPath).split('/');
  if (page === 'learn' && currentTopic(topic) && questionFor(topic, question)) {
    return { page, topic, question, saved: mode === 'saved' };
  }
  if (page === 'map' || page === 'stars') return { page, topic: currentTopic(topic) };
  const [, routeTopic, routeQuestion] = localPath.split('/');
  if (localPath.startsWith('learn/') && currentTopic(routeTopic) && questionFor(routeTopic, routeQuestion)) {
    return { page: 'learn', topic: routeTopic, question: routeQuestion, saved: false };
  }
  return { page: localPath.startsWith('private') ? 'stars' : 'home' };
}
function readStars() {
  if (!app) return { entries: [], available: true };
  try {
    return { entries: storedEntries(localStorage.getItem(storageKey)), available: true };
  } catch {
    return { entries: [], available: false };
  }
}
function render(focus = false) {
  app.innerHTML = view.page === 'home' ? home() : view.page === 'learn' ? answer() : charts();
  const heading = view.page === 'learn' ? questionFor(view.topic, view.question).text : nav[view.page];
  document.title = view.page === 'home' ? siteName : pageTitle(heading);
  if (focus) {
    scrollTo(0, 0);
    document.querySelector('#content').focus({ preventScroll: true });
  }
}
function sync(focus = false) {
  const prior = view;
  view = route();
  if ((view.page === 'stars' || view.saved) && location.pathname !== path('private/')) {
    location.replace(path('private/' + location.hash));
    return;
  }
  if (view.page === 'learn' && !view.saved && location.hash.startsWith('#learn/')) {
    // Request the real page so its first HTML and metadata match the question.
    location.replace(answerURL(view.topic, view.question));
    return;
  }
  notice = '';
  removal = null;
  evidenceOpen = false;
  previous = null;
  face = 'focus';
  state = null;
  if (view.page === 'learn') {
    const stored = view.saved && readStars().entries.find((entry) => entry.topic === view.topic && entry.question === view.question);
    state = stored ? stored.state : initialState(view.topic);
    if (view.saved && !stored) notice = '저장한 조건을 읽을 수 없어 처음 조건으로 열었어요.';
  }
  const changingStar = ['map', 'stars'].includes(view.page) && view.page === prior?.page;
  render(focus && !changingStar);
  if (focus && changingStar) app.querySelector('.star-choice[aria-current]')?.focus({ preventScroll: true });
}
function search(query) {
  const result = findQuestion(query);
  if (result.topic) {
    location.assign(answerURL(result.topic, result.question));
    return;
  }
  const panel = document.querySelector('#search-results');
  const options = result.candidates.length ? result.candidates : topicIds;
  const message = result.candidates.length > 1 ? '관련 개념이 여러 개예요. 준비된 질문을 골라 보세요.'
    : result.candidates.length ? '이 질문에 맞는 답은 아직 없어요. 관련 질문을 골라 보세요.'
      : 'RAG, 캐시, Git 브랜치의 예시 질문을 골라 보세요.';
  panel.innerHTML = '<p role="status">' + message + '</p>' + options.flatMap((id) =>
    topics[id].questions.map((question) => '<a href="' + answerURL(id, question.id) + '">' + question.text + '</a>'),
  ).join('');
  panel.hidden = false;
}

function button(id, label, css = 'control', disabled = false, pressed) {
  return '<button data-js type="button" class="' + css + '" data-action="' + id + '"' +
    (disabled ? ' disabled' : '') + (pressed === undefined ? '' : ' aria-pressed="' + pressed + '"') + '>' + label + '</button>';
}
function evidence(content) {
  return '<details class="evidence"' + (evidenceOpen ? ' open' : '') + '><summary>답이 만들어지는 과정 보기</summary>' + content + '</details>';
}
function ragExperiment() {
  const current = searchProject(state.document);
  const found = searchProject(state.indexed);
  const matches = state.document === state.indexed;
  const indexStatus = matches ? '검색 자료가 현재 README와 같아요.'
    : '아직 수정 ' + (state.indexed === 'before' ? '전' : '후') + ' README에서 찾은 답이에요.';
  return '<h2>문서를 바꾸면 답도 달라질까?</h2><p class="example-label">예시 프로젝트</p>' +
    '<p class="prompt-bubble">이 프로젝트 어떻게 실행해?</p>' +
    '<div class="rig rag-rig"><div class="sheet fold"><h3>' + glyph('file') + ' README.md</h3><div class="document-toggle" role="group" aria-label="README.md 버전">' +
    button('before', '수정 전', 'choice', false, state.document === 'before') + button('after', '수정 후', 'choice', false, state.document === 'after') +
    '</div><code>' + current.command + '</code></div>' +
    '<div class="flow"><span>' + sprite('gold') + ' 검색</span><svg class="flow-arrow" viewBox="0 0 120 22" preserveAspectRatio="none" aria-hidden="true"><path d="M0 11h118m-8-9 9 9-9 9"/></svg>' + glyph('arrow') + '</div>' +
    '<div class="sheet result-sheet"><h3>답변 예시</h3><p class="result-value"><mark>' + found.command + '를 실행하세요.</mark></p>' +
    '<p class="experiment-status">' + indexStatus + '</p></div></div>' +
    '<div class="experiment-actions">' + button('index', '검색 자료 갱신', 'control primary') + commonActions() + '</div>' +
    evidence('<ol><li><strong>찾기</strong> · 예시 질문과 실행에 관련된 낱말로 로컬 문서를 비교했어요. <b>' +
      found.title + '</b>에서 이 대목을 골랐어요. <q>' + found.text + '</q></li>' +
      '<li><strong>함께 보내기</strong> · 실제 RAG는 질문과 찾은 대목을 AI에 같이 보내요.</li>' +
      '<li><strong>답하기</strong> · 이 실험은 찾은 명령을 준비된 문장에 넣어요. 검색 자료를 갱신할 때 모델을 학습시키지 않아요.</li></ol>');
}
const cacheValue = (value) => value === 'before' ? '10MB' : value === 'after' ? '50MB' : '아직 없음';
function cacheExperiment() {
  const status = state.result === 'idle' ? '요청을 보내면 응답이 여기 보여요.'
    : state.result === 'server' ? '지난 요청에서 서버 응답을 받았어요.' : '지난 요청에서 캐시된 응답을 꺼냈어요.';
  return '<h2>원본을 바꾸면 바로 새 값이 보일까?</h2><p class="example-label">예시 API · 파일 업로드 설정</p>' +
    '<div class="rig cache-rig"><div class="sheet"><h3>서버 원본</h3><p class="result-value"><mark>' + cacheValue(state.origin) + '</mark></p>' +
    button('edit', '원본을 50MB로 바꾸기', 'control', state.origin === 'after') + '</div>' +
    '<div class="sheet"><h3>캐시에 저장된 응답</h3><p class="result-value"><mark>' + cacheValue(state.stored) + '</mark></p><p class="experiment-status">' +
    (state.stored === null ? '첫 요청을 기다려요.' : state.fresh ? '유효기간이 남았어요.' : '유효기간이 지났어요.') + '</p>' +
    button('expire', '유효기간 만료', 'control', !state.fresh) + '</div>' +
    '<div class="sheet result-sheet"><h3>마지막으로 받은 응답</h3><p class="result-value"><mark>' + cacheValue(state.stored) + '</mark></p><p class="experiment-status">' +
    status + '</p><p class="experiment-status counter">서버 요청 ' + state.requests + '회</p></div></div>' +
    '<div class="experiment-actions">' + button('request', '요청 보내기', 'control primary') + commonActions() + '</div>' +
    evidence('<ol><li>첫 요청은 서버에서 응답을 받아 캐시에 저장해요.</li><li>원본을 바꿔도 유효기간이 남은 동안은 현재 캐시를 써요.</li>' +
    '<li>이 실험에서는 유효기간이 끝난 뒤 다시 요청하면 서버에서 새 응답을 받아요.</li></ol>');
}
function gitExperiment() {
  const feature = 'C' + (state.commits + 1);
  const graphNodes = state.commits === 0
    ? '<span class="commit-node main-node">C1</span><span class="pointer main-pointer">main</span><span class="pointer feature-pointer">HEAD → feature</span>'
    : '<span class="commit-node main-node">C1</span><span class="pointer main-pointer">main</span>' +
    '<span class="commit-line" aria-hidden="true">' + (state.commits > 1 ? '⋯' : '') + '</span>' +
    '<span class="commit-node feature-node">' + feature + '</span><span class="pointer feature-pointer branched">HEAD → feature</span>';
  return '<h2>한쪽에 커밋하면 어디가 바뀔까?</h2><p class="example-label">예시 저장소 · 현재 브랜치 <code>feature</code></p>' +
    '<div class="rig git-rig"><div class="sheet commit-graph" aria-hidden="true">' + graphNodes + '</div>' +
    '<div class="sheet"><h3>브랜치가 가리키는 커밋</h3><dl class="branch-table"><div><dt>main</dt><dd>C1</dd></div><div><dt>feature</dt><dd>' +
    feature + '</dd></div></dl></div></div>' +
    '<div class="experiment-actions">' + button('commit', 'feature에 커밋', 'control primary') + commonActions() + '</div>' +
    evidence('<ol><li>시작할 때 두 브랜치는 같은 커밋 <code>C1</code>을 가리켜요.</li><li>HEAD가 붙은 <code>feature</code>에서 커밋하면 <code>feature</code>만 새 커밋을 가리켜요.</li>' +
    '<li><code>main</code>은 계속 <code>C1</code>을 가리켜요. <code>C1</code> 같은 표시는 이 예에서 커밋을 구별하기 위해 붙인 이름이에요.</li></ol>');
}
const experiments = { rag: ragExperiment, cache: cacheExperiment, git: gitExperiment };
const faceArt = { focus: 'loop-focus', discovery: 'loop-discovery', success: 'loop-success' };
const portrait = (name, cssClass) => '<span class="loop-portrait ' + cssClass + '">' + picture(name) + '</span>';
const experiment = (topic) => portrait(faceArt[face], 'experiment-reader') + experiments[topic]();

function updateAnswerFace() {
  app.querySelector('.answer-flight').src = path(art[faceArt[face]]);
  app.querySelector('.save-face')?.remove();
}

function clearFace() {
  if (face === 'focus') return;
  face = 'focus';
  if (view.page !== 'learn') return;
  app.querySelector('.experiment-reader img').src = path(art[faceArt.focus]);
  updateAnswerFace();
}

function foundNewResult(topic, action, next) {
  if (topic === 'rag') return action === 'index' && next.indexed !== state.indexed;
  if (topic === 'cache') return action === 'request' && next.stored !== state.stored;
  return action === 'commit';
}

function commonActions() {
  return button('reset', '초기화', 'control light', JSON.stringify(state) === JSON.stringify(initialState(view.topic))) +
    button('previous', '이전 조건 복원', 'control light', previous === null);
}
function answer() {
  const { topic, question } = view;
  const item = topics[topic];
  const current = questionFor(topic, question);
  const note = notes[topic][question];
  const related = item.questions.find((entry) => entry.id !== question);
  const saved = readStars().entries.find((entry) => entry.topic === topic && entry.question === question);
  const savedLabel = saved && JSON.stringify(saved.state) === JSON.stringify(state) ? '내 별에 담았어요' : saved ? '내 별 조건 갱신' : '내 별에 담기';
  return header('learn', true) + '<main class="answer-main"><div class="answer-intro">' +
    '<a class="text-link home-link" href="' + path() + '">' + glyph('back') + '홈으로</a>' +
    title(current.text) +
    '<p class="direct-answer">' + escape(note.answer[0]) + '<mark>' + escape(note.answer[1]) + '</mark>' + escape(note.answer[2]) + '</p>' +
    '<div class="source-row"><a class="text-link" href="' + (note.url ?? item.url) + '" target="_blank" rel="noopener noreferrer">' + escape(note.source ?? item.source) + ' ' + glyph('external') +
    '<span class="sr-only"> (새 탭)</span></a>' +
    (notice ? '<p class="save-notice">' + notice + '</p>' : '') + '</div>' +
    button('save', glyph('star') + ' ' + savedLabel + (face === 'success' ? portrait(faceArt.success, 'save-face') : ''),
      'control save' + (saved ? ' is-saved' : '')) + '</div>' +
    '<section class="answer-notes" aria-labelledby="principle"><h2 id="principle">어떻게 작동하나요?</h2><p>' +
    escape(note.principle) + '</p><p><strong>예시</strong> ' + escape(note.example) + '</p>' +
    '<p><strong>실험에서 확인하기</strong> ' + escape(note.steps) + '</p></section>' +
    '<section class="experiment">' + experiment(topic) + '</section>' +
    '<a class="related-link" href="' + answerURL(topic, related.id) + '">' + related.text + ' ' + glyph('arrow') + '</a></main>';
}

const chartOverview = {
  rag: 'AI가 먼저 찾은 자료를 참고해 답해요.',
  cache: '이전에 받은 응답을 잠시 저장해 두고 다시 써요.',
  git: '브랜치가 어느 커밋을 가리키는지 살펴봐요.',
};
const connections = {
  rag: { cache: '검색 자료와 캐시 응답은 원본이 바뀐 뒤에도 이전 내용을 담고 있을 수 있어요.' },
  cache: { rag: '검색 자료와 캐시 응답은 원본이 바뀐 뒤에도 이전 내용을 담고 있을 수 있어요.', git: '캐시는 받아 둔 응답을 재사용하고, 브랜치는 작업의 기준이 되는 커밋을 가리켜요.' },
  git: { cache: '캐시는 받아 둔 응답을 재사용하고, 브랜치는 작업의 기준이 되는 커밋을 가리켜요.' },
};
const coordinates = { git: [17, 224], cache: [50, 167], rag: [84, 87] };
function chartPath(ids, mine) {
  const sequence = ['git', 'cache', 'rag'].filter((id) => ids.includes(id));
  if (sequence.length < 2) return '';
  const points = sequence.map((id) => [coordinates[id][0] * 10, coordinates[id][1]]);
  const path = points.slice(1).reduce((line, [x, y], index) => {
    const [previousX, previousY] = points[index];
    const middle = (x + previousX) / 2;
    return line + ' C' + middle + ' ' + previousY + ' ' + middle + ' ' + y + ' ' + x + ' ' + y;
  }, 'M' + points[0].join(' '));
  return '<svg class="constellation-line ' + (mine ? 'gold-line' : '') + '" viewBox="0 0 1000 300" preserveAspectRatio="none" aria-hidden="true"><path d="' + path + '"/></svg>';
}
function starSelector(ids, mine, active) {
  return '<div class="star-field">' + chartPath(ids, mine) + ids.map((topic) =>
    '<a class="star-choice ' + topic + '" href="#' + view.page + '/' + topic + '"' +
    (topic === active ? ' aria-current="true"' : '') + '><span class="star-orb">' +
    (mine ? sprite('gold') : '<span class="map-spark" aria-hidden="true">✦</span>') + '</span><span>' + topics[topic].name + '</span></a>',
  ).join('') + '</div>';
}
function starPanel(topic, mine, entries) {
  const item = topics[topic];
  const questions = mine ? item.questions.filter((question) => entries.some((entry) => entry.topic === topic && entry.question === question.id)) : item.questions;
  return '<section class="star-panel" aria-labelledby="selected-topic"><h2 id="selected-topic">' +
    (mine ? glyph('star') : '<span class="map-spark" aria-hidden="true">✦</span>') + ' ' + item.name + '</h2>' +
    '<div class="panel-body"><h3>' + (mine ? '저장한 질문' : chartOverview[topic]) + '</h3>' +
    '<ul class="question-list">' + questions.map((question) =>
      '<li><a href="' + answerURL(topic, question.id, mine) + '">' + question.text + ' ' + glyph('arrow') + '</a></li>',
    ).join('') + '</ul>' +
    (mine ? '' : '<div class="connections"><h3>이어지는 개념</h3>' +
      Object.entries(connections[topic]).map(([id, explanation]) =>
        '<a class="text-link" href="#map/' + id + '">' + topics[id].name + ' ' + glyph('chevron') + '</a><p>' + explanation + '</p>',
      ).join('') + '</div>') + '</div>' +
    (mine ? '<div class="star-panel-foot">' + (removal === topic
      ? '<p>' + item.name + '에 저장한 질문 ' + questions.length + '개를 모두 지울까요?</p><div>' +
        button('confirm-delete', '지우기', 'control primary') + button('cancel-delete', '취소', 'control') + '</div>'
      : button('delete', '별에서 지우기', 'delete-button')) + (notice ? '<p>' + notice + '</p>' : '') +
      '</div>' + picture('companion-read', 'reader panel-reader') : '') + '</section>';
}
function charts() {
  const mine = view.page === 'stars';
  const storage = mine ? readStars() : { entries: [], available: true };
  const ids = mine ? topicIds.filter((topic) => storage.entries.some((entry) => entry.topic === topic)) : topicIds;
  const selected = ids.includes(view.topic) ? view.topic : ids[0];
  const subtitle = mine ? glyph('lock') + ' 이 브라우저에만 저장돼요' : '개념을 골라 어떤 원리로 이어지는지 살펴보세요.';
  return '<div class="chart dark ' + (mine ? 'personal' : 'public-map') + '">' + picture('sky', 'scene-art chart-sky') + header(view.page) +
    '<main class="chart-content' + (selected ? '' : ' empty-chart') + '"><div class="chart-left">' + title(nav[view.page]) +
    '<p class="chart-subtitle">' + subtitle + '</p>' + (selected ? starSelector(ids, mine, selected) : '') + '</div>' +
    (selected ? starPanel(selected, mine, storage.entries) :
      '<section class="empty-card"><h2>' + (storage.available ? '아직 담은 별이 없어요' : '저장한 별을 읽을 수 없어요') + '</h2><p>' +
      (storage.available ? '기술을 실험해 보고 다시 보고 싶은 질문을 별에 담아 보세요.' : '이 브라우저에서 기기 저장 공간을 사용할 수 있는지 확인해 주세요.') +
      '</p><a class="text-link" href="' + answerURL('rag', 'intro') + '">첫 실험 열기 ' + glyph('arrow') + '</a>' +
      (notice ? '<p>' + notice + '</p>' : '') + picture('companion-read', 'reader empty-reader') + '</section>') +
    '</main></div>';
}

function announce(text) {
  announcement.textContent = '';
  requestAnimationFrame(() => { announcement.textContent = text; });
}
function focusAction(action, fallback = '#content') {
  const button = app.querySelector('[data-action="' + action + '"]:not(:disabled)');
  (button ?? app.querySelector(fallback))?.focus({ preventScroll: true });
}
function save() {
  const storage = readStars();
  face = 'focus';
  try {
    if (!storage.available) throw new Error('Unavailable storage');
    const { topic, question } = view;
    const saved = storage.entries.find((entry) => entry.topic === topic && entry.question === question);
    if (JSON.stringify(saved?.state) !== JSON.stringify(state)) {
      localStorage.setItem(storageKey, JSON.stringify(updateEntry(storage.entries, topic, question, state)));
      face = 'success';
    }
    notice = '조건을 담았어요. <a href="' + path('private/#stars/') + view.topic + '">내 별자리에서 보기 ' + glyph('arrow') + '</a>';
    announce('이 브라우저에 실험 조건을 담았어요.');
  } catch {
    notice = '저장하지 못했어요. 이 브라우저의 저장 공간을 확인하고 다시 시도해 주세요.';
    announce(notice);
  }
  render();
  focusAction('save');
}
function deleteStar() {
  try {
    const storage = readStars();
    if (!storage.available) throw new Error('Unavailable storage');
    localStorage.setItem(storageKey, JSON.stringify(storage.entries.filter((entry) => entry.topic !== removal)));
    removal = null;
    notice = '별을 지웠어요.';
    announce(notice);
    render();
    focusAction('delete', '.empty-card a');
  } catch {
    notice = '별을 지우지 못했어요. 다시 시도해 주세요.';
    announce(notice);
    render();
    focusAction('confirm-delete');
  }
}
function experimentAction(action) {
  let next;
  if (action === 'previous') next = previous;
  else if (action === 'reset') next = initialState(view.topic);
  else next = changeState(view.topic, state, action);
  if (!next || JSON.stringify(next) === JSON.stringify(state)) {
    clearFace();
    return;
  }
  face = foundNewResult(view.topic, action, next) ? 'discovery' : 'focus';
  previous = state;
  state = next;
  const status = {
    rag: () => (action === 'index' ? '검색 자료를 갱신했어요. ' : '') + searchProject(state.indexed).command + '를 실행하세요.',
    cache: () => '마지막 응답 ' + cacheValue(state.stored) + '. 서버 요청 ' + state.requests + '회.',
    git: () => 'main이 가리키는 커밋은 C1입니다. feature가 가리키는 커밋은 C' + (state.commits + 1) + '입니다.',
  };
  announce(status[view.topic]());
  document.querySelector('.experiment').innerHTML = experiment(view.topic);
  updateAnswerFace();
  const saveButton = app.querySelector('[data-action="save"].is-saved');
  if (saveButton) {
    const saved = readStars().entries.find((entry) => entry.topic === view.topic && entry.question === view.question);
    saveButton.innerHTML = glyph('star') + ' ' + (JSON.stringify(saved?.state) === JSON.stringify(state) ? '내 별에 담았어요' : '내 별 조건 갱신');
  }
  focusAction(action, action === 'reset' ? '[data-action="previous"]' : '[data-action="request"]');
}

export function staticBody(prefix, topic, question) {
  root = prefix;
  if (!topic) return home();
  view = { page: 'learn', topic, question, saved: false };
  state = initialState(topic);
  previous = null;
  face = 'focus';
  return answer();
}

export function start() {
  app = document.querySelector('#app');
  announcement = document.querySelector('#announcement');
  document.body.classList.add('ready');
  app.addEventListener('submit', (event) => {
    if (event.target.id !== 'search') return;
    event.preventDefault();
    draft = event.target.elements.question.value.trim();
    if (draft) search(draft);
  });
  app.addEventListener('input', (event) => {
    if (event.target.name !== 'question') return;
    draft = event.target.value;
    document.querySelector('#search-results').hidden = true;
  });
  document.querySelector('.skip').addEventListener('click', (event) => {
    event.preventDefault();
    document.querySelector('#content').focus();
  });
  addEventListener('hashchange', () => sync(true));
  addEventListener('pageshow', (event) => {
    if (event.persisted) clearFace();
  });

  app.addEventListener('click', (event) => {
    if (view.page === 'learn' && event.target.closest('.evidence summary')) clearFace();
    const target = event.target.closest('[data-action]');
    if (!target || target.disabled) return;
    const action = target.dataset.action;
    if (view.page === 'learn') {
      evidenceOpen = Boolean(document.querySelector('.evidence')?.open);
      if (action === 'save') save();
      else experimentAction(action);
    }
    if (view.page === 'stars') {
      const selected = document.querySelector('.star-choice[aria-current]')?.classList;
      if (action === 'delete') {
        removal = topicIds.find((topic) => selected?.contains(topic));
        notice = '';
        render();
        focusAction('cancel-delete');
      }
      if (action === 'cancel-delete') {
        removal = null;
        render();
        focusAction('delete');
      }
      if (action === 'confirm-delete') deleteStar();
    }
  });

  sync();
}
