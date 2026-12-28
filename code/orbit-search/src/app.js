import { notes } from './notes.js';
import { topics, topicIds, questionFor, savedQuestionFor, homeQuestions, storageKey, initialState, changeState, readSavedStars, savedStarForTopic, saveStar, removeTopicStars, searchProject, gitPointers, cacheExpiryPath, cacheFromHomeFragment, cacheState, relatedFromHomeFragment, relatedHomeState } from './model.js';

import { pageRequestSummary, reviewChallenge } from './review.js';
import { createSearch } from './search.js';

export { topics } from './model.js';

export const basePath = new URL('./', import.meta.url).pathname;
let root = basePath;
export const siteName = '별타래 실험실';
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
const answerURL = (topic, question, saved = false, review = false) => saved
  ? path('private/#learn/' + topic + '/' + question + '/saved' + (review ? '/review' : ''))
  : path(questionPath(topic, question));
const currentTopic = (value) => topicIds.includes(value) ? value : null;
const title = (value) => '<h1 tabindex="-1" id="content">' + escape(value) + '</h1>';
const nav = { home: '실험', map: '개념 지도', stars: '내 별자리' };
const wave = '<svg class="wave" viewBox="0 0 1536 54" preserveAspectRatio="none" aria-hidden="true"><path d="M0 21C188 -25 344 39 514 48S774 11 942 22s220 44 373 7c89-21 144-17 221-7v32H0Z"/></svg>';

let view;
let state;
let fromHome = false;
let previous;
let face = 'focus';
let draft = '';
let searched = false;
let draftWrite;
let lastDraftWrite = -Infinity;
const draftWriteInterval = 500;
const historyWrites = [];
const pendingDraftKey = id => 'starskein.search.pending.' + id;
let searchCatalog = createSearch([]);
let loadSearchCatalog;
let catalogStatus = 'idle';
let composing = false;
let composingEnter = false;
const resultKinds = { question: '질문·실험', experiment: '실험', reading: '읽을 자료', practice: '연습' };
let evidenceOpen = false;
let notice = '';
let removal = null;
let reviewState;
let reviewStorageAvailable;
let lastSeenStar;

function header(page, answer = false) {
  if (root === '/orbit/') {
    return answer ? '<div class="lab-answer-scene dark">' + picture('sky', 'scene-art answer-sky') +
      picture(faceArt[face], 'answer-flight') + '</div>' : '';
  }
  const active = page === 'learn' ? 'home' : page;
  return '<header class="topbar dark ' + (answer ? 'answer-top' : '') + '">' +
    '<a class="brand" href="' + (root === '/orbit/' ? '/' : path()) + '" aria-label="별타래 홈">' + picture('icon-tail') + '<span>별타래</span></a>' +
    (answer ? picture('sky', 'scene-art answer-sky') + picture(faceArt[face], 'answer-flight') : '') +
    '<nav class="nav" aria-label="주 메뉴">' + Object.entries(nav).map(([key, label]) =>
      '<a' + (key === 'stars' ? ' data-js' : '') + ' href="' + path(key === 'stars' ? 'private/#stars' : key === 'home' ? '' : '#map') + '"' + (active === key ? ' aria-current="' + (answer ? 'location' : 'page') + '"' : '') + '>' + label + '</a>',
    ).join('') + '</nav></header>';
}

const connectedExperiments = [
  ['/learn/web-request', '서버는 언제 DB에 물어볼까?', '조회 요청을 보내고 서버가 언제 DB 연결을 빌리고 돌려주는지 확인해요.'],
  ['/learn/db-connections', '연결이 있어도 왜 기다릴까?', '연결 수를 바꿔 연결이 모자란 경우와 같은 행이 잠긴 경우를 비교해요.'],
  ['/learn/engineer/concurrency', '어떤 순서에서 서로 기다릴까?', '두 작업의 잠금 순서를 바꿔 한쪽만 기다릴 때와 서로 기다릴 때를 비교해요.'],
];

const studyTopics = [
  { id: 'cache', title: '웹·데이터', cue: '앱, 서버, 데이터베이스', experiment: '서버의 한도를 늘려도 앱에 옛값이 남는 이유', action: '응답을 보관하는 기한을 바꾸고 앱이 어느 값을 받는지 확인해요.' },
  { id: 'rag', title: 'AI', cue: '문서와 답변의 근거', experiment: '문서를 고쳤는데 AI는 왜 옛 답을 할까?', action: '원본 문서와 검색 사본을 따로 갱신하며 답변이 무엇을 참고하는지 살펴봐요.' },
  { id: 'git', title: '개발·협업', cue: '내 코드와 팀 브랜치', experiment: '내가 커밋하면 팀 브랜치도 움직일까?', action: '내 브랜치에 커밋을 추가하고 두 브랜치가 가리키는 위치를 비교해요.' },
];

function studyLink(href, label, kind, description = '') {
  return '<li><a href="' + href + '"><span><small>' + kind + '</small><strong>' + escape(label) + '</strong>' +
    (description ? '<span class="topic-item-note">' + escape(description) + '</span>' : '') +
    '</span>' + glyph('arrow') + '</a></li>';
}

function exploreTopics() {
  const selected = app ? currentTopic(history.state?.labTopic) || 'cache' : 'cache';
  return '<section class="lab-topics" aria-labelledby="topics"><h2 id="topics" tabindex="-1">주제 탐색</h2>' +
    '<div class="topic-shelves"><fieldset class="topic-chooser"><legend class="sr-only">학습 주제</legend>' +
    studyTopics.map(({ id, title, cue }) => '<input class="sr-only" type="radio" name="lab-topic" id="topic-' + id + '" value="' + id + '"' +
      (id === selected ? ' checked' : '') + '><label for="topic-' + id + '">' +
      '<span><strong>' + title + '</strong><small>' + cue + '</small></span>' + glyph('chevron') + '</label>').join('') +
    '</fieldset>' + studyTopics.map(({ id: topic, title, experiment, action }) => {
      const [intro, example] = topics[topic].questions;
      const reading = studyLink(answerURL(topic, intro.id), intro.text, '원리');
      const extra = topic === 'cache' ? connectedExperiments.map(([href, title, note]) => studyLink(href, title, '수업 실습', note)).join('') :
        topic === 'git' ? studyLink('/learn/cases', '사례로 판단 연습', '연습') : '';
      return '<section class="topic-panel" data-topic-panel="' + topic + '" aria-labelledby="topic-title-' + topic + '">' +
        '<div class="topic-feature"><div class="topic-feature-copy"><p>' + title + ' 실험</p><h3 id="topic-title-' + topic + '">' + experiment +
        '</h3><p>' + action + '</p><a href="' + answerURL(topic, example.id) + '">실험 시작 ' + glyph('arrow') + '</a></div>' +
        '<div class="topic-feature-art" aria-hidden="true">' + sprite(topic, 'topic-icon') + '</div></div>' +
        '<ul class="topic-related" aria-label="함께 볼 원리와 수업">' + reading + extra + '</ul></section>';
    }).join('') + '</div><nav class="topic-library" aria-label="자료 바로가기">' +
    '<div><h3>질문과 개념</h3><a href="/questions">CS 질문</a><a href="/map">CS 질문 지도</a><a href="#map">세 실험의 개념 지도</a></div>' +
    '<div><h3>학습 자료</h3><a href="/glossary">용어 사전</a><a href="/learn/resources">모든 수업·자격증</a></div></nav></section>';
}

function home() {
  return '<div class="hero dark">' + '<picture class="hero-picture"><source media="(max-width: 600px)" srcset="' + path(art.portrait) + '">' + picture('hero', 'scene-art hero-art') + '</picture>' + header('home') +
    '<main class="hero-content">' + title('오늘은 뭐가 궁금해요?') +
    '<form data-js class="search" id="lab-search" role="search"><label>' + glyph('search') +
    '<span class="sr-only">기술 이름이나 질문</span><input id="search" type="search" enterkeyhint="search" aria-describedby="search-scope" placeholder="기술 이름이나 궁금한 점" maxlength="180" autocomplete="off" value="' + escape(draft) + '"></label>' +
    '<button aria-label="검색">' + glyph('arrow') + '</button></form>' +
    '<p id="search-scope" class="search-scope">' + (root === '/' ?
      '캐시, Git 브랜치, RAG의 예시 질문과 실험을 찾아요.' :
      '별타래의 실험, 공개 수업, 연습을 찾아요. 웹 요청이나 Jira로 시작해 보세요.') +
    '</p></main>' + wave + '</div>' +
    '<section id="search-results" class="search-results" aria-labelledby="result-heading" hidden></section>' +
    (root === '/orbit/' ? exploreTopics() : '<section class="home-activities" aria-labelledby="activities"><div class="section-head"><h2 id="activities">바로 해보는 실험</h2>' +
    '<a class="text-link" data-js href="#map">세 실험의 개념 지도 ' + glyph('chevron') + '</a></div>' +
    '<ul class="activity-grid" role="list">' + topicIds.map((topic) => {
      const { description, questions: [intro, ...followUps] } = topics[topic];
      return '<li><a class="activity" href="' + answerURL(topic, intro.id) + '">' + sprite(topic, 'activity-art') +
        '<div class="activity-copy"><strong class="activity-title">' + escape(intro.text) +
        '<span class="activity-arrow desktop-arrow">' + glyph('arrow') + '</span></strong><p>' + description + '</p></div>' +
        '<span class="activity-arrow mobile-arrow">' + glyph('arrow') + '</span></a>' +
        followUps.map(question => '<a class="activity-next" href="' + answerURL(topic, question.id) + '">' +
          glyph('chevron') + escape(question.text) + '</a>').join('') + '</li>';
    }).join('') + '</ul></section>');
}

function route() {
  const localPath = location.pathname.slice(root.length).replace(/\/?index\.html$/, '/');
  const legacy = location.hash.replace(/^#\/?/, '');
  const [page, topic, question, mode, action] = (legacy || localPath).split('/');
  const saved = mode === 'saved';
  if (page === 'learn' && currentTopic(topic) && (saved ? savedQuestionFor(topic, question) : questionFor(topic, question))) {
    return { page, topic, question, saved, review: saved && action === 'review' };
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
  return readSavedStars(() => localStorage);
}
function render(focus = false) {
  app.innerHTML = view.page === 'home' ? home() : view.review ? review() : view.page === 'learn' ? answer() : charts();
  const heading = view.page === 'learn' ? savedQuestionFor(view.topic, view.question).text : nav[view.page];
  for (const link of document.querySelectorAll('.ss-nav [data-section]')) {
    const active = view.page === 'stars' || view.saved ? 'records' : 'experiment';
    if (link.dataset.section === active) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
  for (const summary of document.querySelectorAll('[data-desktop-section]')) {
    const active = view.page === 'stars' || view.saved ? 'practice' : 'explore';
    if (summary.dataset.desktopSection === active) summary.setAttribute('aria-current', 'location');
    else summary.removeAttribute('aria-current');
  }
  if (view.page === 'home' && searched) showResults();
  document.title = view.page === 'home' ? siteName : pageTitle(view.review ? '복습 · ' + heading : heading);
  if (focus) {
    scrollTo(0, 0);
    document.querySelector('#content').focus({ preventScroll: true });
  }
}
function sync(focus = false) {
  const prior = view;
  view = route();
  if ((view.page === 'stars' || view.saved) && location.pathname !== path('private/')) {
    location.replace(path('private/') + location.search + location.hash);
    return;
  }
  if (view.page === 'learn' && !view.saved && /^#\/?learn\//.test(location.hash)) {
    // Request the real page so its first HTML and metadata match the question.
    location.replace(answerURL(view.topic, view.question) + location.search);
    return;
  }
  notice = '';
  removal = null;
  evidenceOpen = false;
  previous = null;
  face = 'focus';
  state = null;
  fromHome = false;
  if (view.page === 'learn') {
    const storage = readStars();
    lastSeenStar = storage.entries.find(entry => entry.topic === view.topic && entry.question === view.question);
    const stored = view.saved ? lastSeenStar : undefined;
    state = stored ? stored.state : initialState(view.topic);
    if (!view.saved && location.pathname === cacheExpiryPath && view.topic === 'cache' && view.question === 'expiry') {
      const carried = cacheFromHomeFragment(location.hash);
      const restored = carried ?? cacheState(history.state?.cacheExplanation);
      if (restored) {
        state = restored;
        fromHome = true;
        if (carried) history.replaceState({ ...history.state, cacheExplanation: carried }, '', location.pathname + location.search);
      }
    }
    const relatedPath = (view.topic === 'git' && view.question === 'main') ||
      (view.topic === 'rag' && view.question === 'update');
    if (!view.saved && root === '/orbit/' && relatedPath && location.pathname.replace(/\/$/, '') === answerURL(view.topic, view.question).replace(/\/$/, '')) {
      const carried = relatedFromHomeFragment(view.topic, location.hash);
      const restored = carried ?? relatedHomeState(view.topic, history.state?.relatedExplanation);
      if (restored) {
        state = restored;
        fromHome = true;
        if (carried) history.replaceState({ ...history.state, relatedExplanation: { topic: view.topic, state } }, '', location.pathname + location.search);
      }
    }
    reviewState = stored?.state;
    reviewStorageAvailable = storage.available && !storage.partial;
    if (view.saved && !view.review && !stored) notice = '저장한 조건을 읽을 수 없어 처음 조건으로 열었어요.';
  }
  const changingStar = ['map', 'stars'].includes(view.page) && view.page === prior?.page;
  render(focus && !changingStar);
  if (focus && changingStar) app.querySelector('.star-choice[aria-current]')?.focus({ preventScroll: true });
}
function paintSearch(focus = false) {
  const { state, entries } = searchCatalog(draft);
  const panel = app.querySelector('#search-results');
  const refocus = panel.querySelector('h2') === document.activeElement;
  const pending = catalogStatus === 'loading' && state !== 'prompt';
  const failed = catalogStatus === 'failed' && state !== 'prompt';
  const heading = pending ? '자료 목록을 불러오고 있어요' : state === 'prompt' ? '어떤 기술을 찾고 있나요?'
    : state === 'empty' ? '맞는 자료를 찾지 못했어요' : '검색 결과';
  const suggestions = root === '/' ? ['캐시', 'Git 브랜치', 'RAG'] : ['웹 요청', 'DB 연결', '캐시'];
  const examples = '<p>기술 이름이나 궁금한 동작을 입력해 보세요.</p><div class="search-examples">' +
    suggestions.map(example => '<button type="button" data-search-example="' + escape(example) + '">' +
      escape(example) + '</button>').join('') + '</div>';
  const cards = '<ul class="search-list">' + entries.map(entry => {
    const href = entry.path ?? answerURL(entry.topic, entry.question);
    return '<li><a href="' + escape(href) + '"><span class="search-kind">' + resultKinds[entry.kind] +
      (entry.collection ? ' · ' + escape(entry.collection) : '') + '</span><strong>' + escape(entry.title) + '</strong>' +
      (entry.description ? '<span class="search-description">' + escape(entry.description) + '</span>' : '') +
      '</a></li>';
  }).join('') + '</ul>';
  const questionLink = root === '/' ? '' : '<a href="/questions">CS 질문 목록에서 더 찾아보기 →</a>';
  const retry = failed ? '<p>수업 목록을 열지 못했어요. 아래에는 실험실 질문만 표시돼요.</p>' +
    '<div class="search-examples"><button type="button" data-search-retry>수업 목록 다시 열기</button></div>' : '';
  panel.innerHTML = '<h2 id="result-heading" tabindex="-1">' + heading + '</h2>' +
    (pending ? '' : retry + (entries.length ? cards : examples) + '<div class="search-next">' +
    '<a href="#search" data-search-edit>검색어 바꾸기 ↑</a>' + questionLink + '</div>');
  panel.hidden = false;
  if (focus || refocus) panel.querySelector('h2').focus({ preventScroll: !focus });
}

function showSearch(query) {
  draft = query.slice(0, 180);
  searched = true;
  writeSearchHistory();
  showResults(true);
}

function showResults(focus = false) {
  if (root !== '/' && catalogStatus === 'idle' && searchCatalog(draft).state !== 'prompt') {
    catalogStatus = 'loading';
    loadSearchCatalog().then(catalog => {
      searchCatalog = createSearch(catalog);
      catalogStatus = 'ready';
    }, () => {
      catalogStatus = 'failed';
    }).finally(() => {
      if (searched && view.page === 'home') paintSearch();
    });
  }
  paintSearch(focus);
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
  const { feature } = gitPointers(state);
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
function savedPageRequest() {
  const { topic, question } = view;
  return header('learn', true) + '<main class="answer-main lab-review">' +
    '<a class="text-link" href="' + path('private/#stars/cache') + '">' + glyph('back') + '내 별자리</a>' +
    title(homeQuestions.cache.text) +
    (reviewState ? '<div class="lab-review-sheet"><p class="review-context">' + escape(pageRequestSummary(reviewState)) +
      '</p><a class="text-link" href="' + answerURL(topic, question, true, true) + '">이 조건으로 복습하기 ' + glyph('arrow') + '</a></div>'
      : '<p>이 질문에 담은 별을 읽지 못했어요.</p>') +
    '<a class="text-link" href="/#experiment-cache">페이지 열기 실험 다시 하기 ' + glyph('arrow') + '</a></main>';
}

function answer() {
  const { topic, question } = view;
  if (question === homeQuestions.cache.id) return savedPageRequest();
  const item = topics[topic];
  const current = savedQuestionFor(topic, question);
  const lesson = current.lesson ?? question;
  const note = notes[topic][lesson];
  const related = item.questions.find((entry) => entry.id !== lesson);
  const { entries } = readStars();
  const saved = entries.find((entry) => entry.topic === topic && entry.question === question);
  const relatedStar = savedStarForTopic(entries, topic, related.id);
  const savedLabel = saved && JSON.stringify(saved.state) === JSON.stringify(state) ? '내 별에 담았어요' : saved ? '내 별 조건 갱신' : '내 별에 담기';
  return header('learn', true) + '<main class="answer-main"><div class="answer-intro">' +
    '<a class="text-link home-link" href="' + path() + '">' + glyph('back') + '실험 목록으로</a>' +
    title(current.text) +
    '<p class="direct-answer">' + escape(note.answer[0]) + '<mark>' + escape(note.answer[1]) + '</mark>' + escape(note.answer[2]) + '</p>' +
    '<div class="source-row"><a class="text-link" href="' + (note.url ?? item.url) + '" target="_blank" rel="noopener noreferrer">' + escape(note.source ?? item.source) + ' ' + glyph('external') +
    '<span class="sr-only"> (새 탭)</span></a>' +
    (notice ? '<p class="save-notice">' + notice + '</p>' : '') +
    (fromHome ? '<p class="save-notice">홈에서 보던 실험 조건이에요. 나중에 다시 열려면 내 별에 담아 주세요.</p>' : '') +
    '<p class="answer-saved-change" hidden>다른 탭에서 별이 바뀌었어요. 이 화면의 조건은 그대로예요.</p></div>' +
    (view.saved ? '<a class="text-link saved-review-link" href="' + answerURL(topic, question, true, true) +
      '"' + (saved ? '' : ' hidden') + '>이 조건으로 복습하기 ' + glyph('arrow') + '</a>' : '') +
    button('save', glyph('star') + ' ' + savedLabel + (face === 'success' ? portrait(faceArt.success, 'save-face') : ''),
      'control save' + (saved ? ' is-saved' : '')) + '</div>' +
    '<section class="experiment">' + experiment(topic) + '</section>' +
    '<section class="answer-notes" aria-labelledby="principle"><h2 id="principle">어떻게 작동하나요?</h2><p>' +
    escape(note.principle) + '</p><p><strong>예시</strong> ' + escape(note.example) + '</p>' +
    '<p><strong>실험에서 확인하기</strong> ' + escape(note.steps) + '</p></section>' +
    '<div class="answer-next"><a class="related-link" href="' + answerURL(topic, related.id) + '">' + escape(related.text) + ' ' + glyph('arrow') + '</a>' +
    '<p class="answer-next-meta">새 예시로 시작해요.</p>' +
    (view.saved ? '' : '<a class="text-link related-saved-link"' + (relatedStar
      ? ' href="' + answerURL(topic, relatedStar.question, true) + '"' : ' hidden') + '>별에 담은 조건 열기 <span>' +
      (relatedStar && relatedStar.question !== related.id ? escape(savedQuestionFor(topic, relatedStar.question).text) : '') + '</span></a>') + '</div>' +
    (root === '/orbit/' && topic === 'cache' ? '<aside class="lab-next"><h2>웹 요청이 서버에 닿기까지</h2><p>앱이 보관한 응답을 쓸 수 없으면 서버에 요청을 보내요. 서버가 DB에서 값을 읽는 예시를 볼 수 있어요.</p><a href="/learn/web-request">웹 요청에서 DB 조회까지 ' + glyph('arrow') + '</a><a href="/learn/db-connections">DB 연결·잠금·대기 ' + glyph('arrow') + '</a></aside>' : '') +
    '</main>';
}

function review() {
  const { topic, question } = view;
  const current = savedQuestionFor(topic, question);
  const back = '<a class="text-link" href="' + path('private/#stars/') + topic + '">' + glyph('back') + '내 별자리</a>';
  const lead = '<main class="answer-main lab-review">' + back + title('저장한 실험 복습') + '<p class="lab-review-question">' +
    escape(current.text) + '</p>';
  if (!reviewState) {
    const experiment = current === homeQuestions.cache ? '/#experiment-cache' : answerURL(topic, current.lesson ?? question);
    const message = reviewStorageAvailable
      ? '이 질문에 담은 별이 없어요. 내 별자리에서 다른 질문을 고르거나 이 실험을 열어 보세요.'
      : '이 브라우저에 담은 별을 읽지 못했어요. 저장 설정을 확인한 뒤 다시 읽어 보세요.';
    return lead + '<p>' + message + '</p>' + button('retry-review', '저장한 조건 다시 읽기') +
      ' <a class="text-link" href="' + experiment + '">실험 열기</a></main>';
  }
  const challenge = reviewChallenge(topic, reviewState, question);
  if (!challenge) return lead + '<p>이 조건에서는 커밋을 더 추가할 수 없어요.</p><a class="text-link" href="' +
    answerURL(topic, question, true) + '">저장한 실험 열기</a></main>';
  const related = current === homeQuestions.cache ? questionFor('cache', 'expiry')
    : topics[topic].questions.find(entry => entry.id !== (current.lesson ?? question));
  return lead + '<div class="review-update" hidden><p>다른 탭에서 별이 바뀌었어요. 지금 풀고 있는 조건은 그대로예요.</p>' +
    button('retry-review', '새로 저장한 조건 읽기') + '</div><div class="lab-review-sheet"><p class="review-context">' + escape(challenge.context) + '</p><p>' +
    escape(challenge.scenario) + '</p><form id="star-review">' +
    (challenge.switchLabel ? '<label class="review-switch"><input type="checkbox" name="variant"> ' + challenge.switchLabel + '</label>' : '') +
    '<fieldset><legend>결과 예상하기</legend>' + challenge.choices.map((choice, index) =>
      '<label class="review-choice"><input type="radio" name="guess" value="' + index + '" required> <span>' + escape(choice) + '</span></label>',
    ).join('') + '</fieldset><button type="submit" class="control primary">' + challenge.action +
    '</button><div class="review-result" hidden><p></p><a class="text-link" href="' +
    answerURL(topic, related.id) + '">다음 질문 · ' + escape(related.text) + ' ' + glyph('arrow') + '</a></div></form></div>' +
    '<a class="text-link" href="' + answerURL(topic, question, true) + '">저장한 실험 열기 ' + glyph('arrow') + '</a></main>';
}

function checkReview(form) {
  const challenge = reviewChallenge(view.topic, reviewState, view.question);
  if (!challenge || !form.elements.guess.value) return;
  const guess = challenge.choices[Number(form.elements.guess.value)];
  const result = challenge.run(Boolean(form.elements.variant?.checked));
  const output = form.querySelector('.review-result');
  output.hidden = false;
  const message = (guess === result.answer ? '예상과 같아요. ' : '예상과 달라요. ') +
    result.answer + '. ' + result.reason;
  output.querySelector('p').textContent = message;
  announce(message);
}

function refreshAnswerStar() {
  const { topic, question } = view;
  if (question === homeQuestions.cache.id) {
    refreshReview();
    return;
  }
  const { entries } = readStars();
  const relatedLink = app.querySelector('.related-saved-link');
  if (relatedLink) {
    const related = topics[topic].questions.find(entry => entry.id !== question);
    const star = savedStarForTopic(entries, topic, related.id);
    if (star) {
      relatedLink.href = answerURL(topic, star.question, true);
      relatedLink.querySelector('span').textContent = star.question === related.id ? '' : savedQuestionFor(topic, star.question).text;
    } else {
      if (relatedLink === document.activeElement) app.querySelector('.related-link')?.focus({ preventScroll: true });
      relatedLink.removeAttribute('href');
      relatedLink.querySelector('span').textContent = '';
    }
    relatedLink.hidden = !star;
  }
  const current = entries.find(entry => entry.topic === topic && entry.question === question);
  if (JSON.stringify(current) === JSON.stringify(lastSeenStar)) return;
  lastSeenStar = current;
  const link = app.querySelector('.saved-review-link');
  if (link) {
    if (!current && link === document.activeElement) app.querySelector('#content')?.focus({ preventScroll: true });
    link.hidden = !current;
  }
  const label = app.querySelector('[data-action="save"]');
  label.classList.toggle('is-saved', Boolean(current));
  label.innerHTML = glyph('star') + ' ' + (current
    ? JSON.stringify(current.state) === JSON.stringify(state) ? '내 별에 담았어요' : '내 별 조건 갱신'
    : '내 별에 담기');
  if (view.saved) {
    app.querySelector('.answer-saved-change').hidden = false;
    announce('다른 탭에서 별이 바뀌었어요.');
  }
}

function refreshReview() {
  const storage = readStars();
  const saved = storage.entries.find(entry => entry.topic === view.topic && entry.question === view.question);
  const available = storage.available && !storage.partial;
  const changed = available !== reviewStorageAvailable || JSON.stringify(saved?.state) !== JSON.stringify(reviewState);
  const update = app.querySelector('.review-update');
  if (update) {
    if (changed && update.hidden) announce('다른 탭에서 별이 바뀌었어요.');
    update.hidden = !changed;
    return;
  }
  if (changed) sync(true);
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
  const questions = mine ? [...item.questions, homeQuestions[topic]]
    .filter(question => entries.some(entry => entry.topic === topic && entry.question === question.id)) : item.questions;
  return '<section class="star-panel" aria-labelledby="selected-topic"><h2 id="selected-topic">' +
    (mine ? glyph('star') : '<span class="map-spark" aria-hidden="true">✦</span>') + ' ' + item.name + '</h2>' +
    '<div class="panel-body"><h3>' + (mine ? '저장한 질문' : chartOverview[topic]) + '</h3>' +
    '<ul class="question-list">' + questions.map((question) =>
      '<li><a href="' + answerURL(topic, question.id, mine) + '">' + question.text + ' ' + glyph('arrow') + '</a>' +
      (mine ? '<a class="star-review-link" href="' + answerURL(topic, question.id, true, true) + '" aria-label="' +
        escape(question.text + ' 복습하기') + '">복습하기</a>' : '') + '</li>',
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
  const localRecords = mine && root === '/orbit/' && location.protocol === 'http:' && location.hostname === '127.0.0.1'
    && matchMedia('(min-width: 801px)').matches;
  const storage = mine ? readStars() : { entries: [], available: true };
  const ids = mine ? topicIds.filter((topic) => storage.entries.some((entry) => entry.topic === topic)) : topicIds;
  const selected = ids.includes(view.topic) ? view.topic : ids[0];
  const subtitle = mine ? glyph('lock') + ' 이 브라우저에만 저장돼요' : '캐시, Git 브랜치, RAG에서 서로 이어지는 질문을 살펴보세요.';
  return '<div class="chart dark ' + (mine ? 'personal' : 'public-map') + '">' + picture('sky', 'scene-art chart-sky') + header(view.page) +
    '<main class="chart-content' + (selected ? '' : ' empty-chart') + '"><div class="chart-left">' + title(nav[view.page]) +
    '<p class="chart-subtitle">' + subtitle + '</p>' +
    (localRecords ? '<p class="chart-subtitle"><a class="text-link" href="/learn/progress#saved-questions">담은 문답 보기 ' + glyph('arrow') + '</a></p>' : '') +
    (storage.partial ? '<p class="chart-subtitle">일부 별을 읽지 못했어요. 읽은 별은 열 수 있어요.</p>' : '') +
    (selected ? starSelector(ids, mine, selected) : '') + '</div>' +
    (selected ? starPanel(selected, mine, storage.entries) :
      '<section class="empty-card"><h2>' + (storage.available ? (localRecords ? '아직 담은 실험이 없어요' : '아직 담은 별이 없어요') : '저장한 별을 읽을 수 없어요') + '</h2><p>' +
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
  face = 'focus';
  try {
    const { topic, question } = view;
    if (saveStar(localStorage, topic, question, state)) face = 'success';
    lastSeenStar = readStars().entries.find(entry => entry.topic === topic && entry.question === question);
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
    removeTopicStars(localStorage, removal);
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
  if (fromHome) {
    const carried = view.topic === 'cache' ? { cacheExplanation: next }
      : { relatedExplanation: { topic: view.topic, state: next } };
    history.replaceState({ ...history.state, ...carried }, '');
  }
  const status = {
    rag: () => (action === 'index' ? '검색 자료를 갱신했어요. ' : '') + searchProject(state.indexed).command + '를 실행하세요.',
    cache: () => '마지막 응답 ' + cacheValue(state.stored) + '. 서버 요청 ' + state.requests + '회.',
    git: () => {
      const { main, feature } = gitPointers(state);
      return 'main이 가리키는 커밋은 ' + main + ', feature가 가리키는 커밋은 ' + feature + '예요.';
    },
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

function readSearchHistory() {
  clearTimeout(draftWrite);
  draftWrite = undefined;
  let restored = history.state?.labSearch;
  if (restored?.id) {
    try {
      const pending = sessionStorage.getItem(pendingDraftKey(restored.id));
      if (pending !== null) restored = JSON.parse(pending);
    } catch {
      // History remains available if the browser blocks tab storage.
    }
  }
  const value = typeof restored?.draft === 'string' ? restored.draft.slice(0, 180) : '';
  const submitted = restored?.searched === true;
  const changed = value !== draft || submitted !== searched;
  draft = value;
  searched = submitted;
  return changed;
}

function writeSearchHistory() {
  clearTimeout(draftWrite);
  draftWrite = undefined;
  const now = performance.now();
  while (historyWrites[0] <= now - 30000) historyWrites.shift();
  const existingId = history.state?.labSearch?.id;
  const id = existingId ?? crypto.randomUUID?.();
  const saved = history.state?.labSearch;
  const entry = { id, draft, searched };
  if (saved?.draft === draft && saved?.searched === searched) return;
  if (historyWrites.length >= 80) {
    keepPendingDraft(existingId, entry);
    draftWrite = setTimeout(writeSearchHistory, historyWrites[0] + 30001 - now);
    return;
  }
  try {
    history.replaceState({ ...history.state, labSearch: entry }, '');
    historyWrites.push(now);
    lastDraftWrite = now;
  } catch (error) {
    if (error.name !== 'SecurityError' && error.name !== 'QuotaExceededError') throw error;
    keepPendingDraft(existingId, entry);
    return;
  }
  if (!id) return;
  try {
    sessionStorage.removeItem(pendingDraftKey(id));
  } catch {
    // The current visit already carries the draft.
  }
}

function keepPendingDraft(id, entry) {
  if (!id) return;
  try {
    sessionStorage.setItem(pendingDraftKey(id), JSON.stringify(entry));
  } catch {
    // Keep the current field usable even with storage disabled.
  }
}

function scheduleSearchDraft() {
  const remaining = draftWriteInterval - (performance.now() - lastDraftWrite);
  if (remaining <= 0) writeSearchHistory();
  else if (draftWrite === undefined) draftWrite = setTimeout(writeSearchHistory, remaining);
}

function flushSearchDraft() {
  if (draftWrite !== undefined) writeSearchHistory();
}

function reconcileSearchHistory() {
  if (view.page !== 'home' || !readSearchHistory()) return;
  app.querySelector('#search').value = draft;
  app.querySelector('#search-results').hidden = !searched;
  if (searched) showResults();
}

export function start(loadCatalog) {
  loadSearchCatalog = loadCatalog;
  readSearchHistory();
  app = document.querySelector('#app');
  announcement = document.querySelector('#announcement');
  document.body.classList.add('ready');
  app.addEventListener('submit', (event) => {
    if (event.target.id === 'star-review') {
      event.preventDefault();
      checkReview(event.target);
      return;
    }
    if (event.target.id !== 'lab-search') return;
    event.preventDefault();
    const blocked = composing || composingEnter;
    composingEnter = false;
    if (!blocked) showSearch(event.target.querySelector('#search').value);
  });
  app.addEventListener('input', (event) => {
    if (event.target.name === 'lab-topic' && event.target.checked) {
      history.replaceState({ ...history.state, labTopic: event.target.value }, '');
      return;
    }
    if (event.target.form?.id === 'star-review') {
      const output = app.querySelector('.review-result');
      output.hidden = true;
      output.querySelector('p').textContent = '';
      if (event.target.name !== 'guess') {
        for (const choice of event.target.form.elements.guess) choice.checked = false;
      }
      return;
    }
    if (event.target.id !== 'search' || composing || event.isComposing) return;
    editSearchDraft(event.target.value);
  });
  function editSearchDraft(value) {
    value = value.slice(0, 180);
    if (value === draft) return;
    draft = value;
    searched = false;
    app.querySelector('#search-results').hidden = true;
    scheduleSearchDraft();
  }
  app.addEventListener('compositionstart', (event) => {
    if (event.target.id === 'search') composing = true;
  });
  app.addEventListener('compositionend', (event) => {
    if (event.target.id === 'search') {
      composing = false;
      editSearchDraft(event.target.value);
    }
  });
  app.addEventListener('keydown', (event) => {
    if (event.target.id === 'search' && (event.key === 'Enter' || event.keyCode === 229)) {
      composingEnter = composing || event.isComposing || event.keyCode === 229;
      if (composingEnter) setTimeout(() => { composingEnter = false; }, 0);
    }
  });
  app.addEventListener('focusout', (event) => {
    if (event.target.id === 'search') {
      if (!composing) editSearchDraft(event.target.value);
      composing = false;
      composingEnter = false;
      flushSearchDraft();
    }
  });
  document.querySelector('.skip').addEventListener('click', (event) => {
    event.preventDefault();
    document.querySelector(location.hash === '#topics' ? '#topics' : '#content').focus();
  });
  let lastHash = location.hash;
  addEventListener('popstate', () => {
    if (location.hash === lastHash) reconcileSearchHistory();
  });
  addEventListener('hashchange', () => {
    lastHash = location.hash;
    const section = location.hash === '#search' ? '#search' : location.hash === '#topics' ? '#topics' : null;
    if (section && view.page === 'home') {
      reconcileSearchHistory();
      app.querySelector(section)?.focus();
      return;
    }
    readSearchHistory();
    sync(!section);
    if (section && view.page === 'home') app.querySelector(section)?.focus();
  });
  window.navigation?.addEventListener('navigate', (event) => {
    if (event.navigationType !== 'replace') flushSearchDraft();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushSearchDraft();
  });
  addEventListener('pagehide', flushSearchDraft);
  addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    if (view.page === 'home') reconcileSearchHistory();
    else if (view.page === 'stars') render();
    else if (view.review) refreshReview();
    else {
      clearFace();
      if (view.page === 'learn') refreshAnswerStar();
    }
  });

  addEventListener('storage', event => {
    if (event.key !== storageKey && event.key !== null) return;
    if (view.page === 'stars') {
      const wasFocused = app.contains(document.activeElement);
      const href = document.activeElement?.getAttribute('href');
      render();
      if (wasFocused) ([...app.querySelectorAll('a')].find(link => link.getAttribute('href') === href) ||
        app.querySelector('#content'))?.focus({ preventScroll: true });
    }
    if (view.review) refreshReview();
    else if (view.page === 'learn') refreshAnswerStar();
  });

  app.addEventListener('click', (event) => {
    if (view.page === 'home' && event.target.closest('a[href]')) flushSearchDraft();
    if (view.page === 'home') {
      const example = event.target.closest('[data-search-example]');
      if (example) {
        app.querySelector('#search').value = example.dataset.searchExample;
        showSearch(example.dataset.searchExample);
      } else if (event.target.closest('[data-search-retry]')) {
        location.reload();
      } else if (event.target.closest('[data-search-edit]')) {
        event.preventDefault();
        app.querySelector('#search').focus();
      }
      return;
    }
    if (view.review) {
      if (event.target.closest('[data-action="retry-review"]')) {
        sync(true);
        announce(reviewState ? '저장한 조건을 다시 읽었어요.' : '저장한 조건을 열지 못했어요.');
      }
      return;
    }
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
  const homeSection = location.hash === '#topics' ? '#topics' : location.hash === '#search' && !searched ? '#search' : null;
  if (view.page === 'home' && homeSection) {
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) app.querySelector(homeSection)?.focus();
    });
  }
}
