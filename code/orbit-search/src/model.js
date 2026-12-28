export const topics = {
  rag: {
    name: 'RAG', description: 'AI가 어떤 자료를 참고했는지 살펴봐요',
    source: 'AWS · RAG의 작동 방식',
    url: 'https://aws.amazon.com/ko/what-is/retrieval-augmented-generation/',
    questions: [
      { id: 'intro', text: 'RAG가 뭐야?', aliases: ['rag', '검색 증강 생성', 'retrieval augmented generation', 'what is rag', 'rag가 뭔가요', 'rag란', 'rag란 무엇인가요', 'rag가 뭔데', 'rag가 뭐예요', 'rag가 무엇인가요', 'rag는 무엇인가요', 'rag 설명해 줘'] },
      { id: 'update', homeText: '문서를 고쳤는데 AI는 왜 옛날 답을 할까?', text: '문서가 바뀌면 AI도 다시 학습시켜야 해?', aliases: ['rag', 'AI가 옛날 답을 해요', 'AI가 이전 답을 보여 줘요', 'rag 문서 갱신', 'rag 문서 업데이트', 'rag 다시 학습', '문서가 바뀌면 모델을 다시 학습시켜야 하나요', 'rag reindex', 'rag retraining'] },
    ],
  },
  cache: {
    name: '캐시', description: '같은 요청을 두 번 보내 봐요',
    source: 'MDN · HTTP 캐싱',
    url: 'https://developer.mozilla.org/ko/docs/Web/HTTP/Guides/Caching',
    questions: [
      { id: 'intro', homeText: '같은 요청인데 두 번째는 왜 빠를까?', text: '캐시는 왜 빨라?', aliases: ['캐시', '캐싱', 'http 캐시', 'cache', 'caching', 'http cache', 'what is cache', '캐시가 뭐야', '캐시가 왜 빨라', '캐시는 왜 빠른가요', '캐시는 왜 빨라요', '캐시란', '캐시가 뭔가요', 'why is caching fast'] },
      { id: 'expiry', homeText: '업로드 한도를 올렸는데 왜 그대로일까?', text: '원본이 바뀌었는데 왜 옛 값이 보여?', aliases: ['캐시 만료', '캐시 옛 값', '캐시 원본 수정', 'cache expiry', 'cache expiration', '캐시 때문에 이전 값이 보이는 이유'] },
    ],
  },
  git: {
    name: 'Git 브랜치', description: '커밋을 추가하고 변화를 살펴봐요',
    source: 'Pro Git · 브랜치란 무엇인가',
    url: 'https://git-scm.com/book/ko/v2/Git-브랜치-브랜치란-무엇인가',
    questions: [
      { id: 'intro', text: 'Git 브랜치는 어떻게 나뉘어?', aliases: ['git', 'git 브랜치', '브랜치', 'git branch', 'branch', 'what is a git branch', '깃', '깃 브랜치', '깃 브랜치란', 'git 브랜치가 뭐야', '브랜치는 어떻게 나뉘어', '브랜치란', 'git 브랜치란'] },
      { id: 'main', homeText: '내 브랜치에 올린 커밋이 main도 바꿀까?', text: 'feature에서 커밋하면 main도 움직여?', aliases: ['feature 커밋 main', 'git main 이동', 'git head', 'git commit', 'feature commit main', 'feature에서 커밋하면 main도 바뀌어', 'does committing to feature move main'] },
    ],
  },
};

export const homeQuestions = {
  rag: { id: 'home-documents', text: 'AI는 어떤 문서를 보고 답할까?', label: 'AI가 보는 문서', lesson: 'update' },
  cache: { id: 'home-page-request', text: '같은 페이지를 다시 열 때도 서버에 물어볼까?', label: '페이지 다시 열기', lesson: 'intro' },
  git: { id: 'home-branches', text: '여럿이 한 프로젝트에서 어떻게 따로 작업할까?', label: '팀과 따로 작업하기', lesson: 'main' },
};

export const topicIds = Object.keys(topics);
export const storageKey = 'orbit.observe.stars.v1';
export const questionFor = (topic, id) => topics[topic]?.questions.find((question) => question.id === id);
export function savedQuestionFor(topic, id) {
  const home = homeQuestions[topic];
  return home?.id === id ? home : questionFor(topic, id);
}

export function initialState(topic) {
  if (topic === 'rag') return { document: 'before', indexed: 'before' };
  if (topic === 'cache') return { origin: 'before', stored: null, fresh: false, requests: 0, result: 'idle' };
  return { commits: 0 };
}

export function changeState(topic, state, action) {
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
  if (topic === 'git' && action === 'commit' && state.commits < Number.MAX_SAFE_INTEGER) return { commits: state.commits + 1 };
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

export const cacheExpiryPath = '/orbit/learn/cache/expiry';
export const cacheState = (state) => trustedState('cache', state);
const homeCacheFragment = '#home-cache=';

export function cacheExplanationHref(state) {
  if (state.result === 'idle') return cacheExpiryPath;
  const fields = [Number(state.origin === 'after'), Number(state.stored === 'after'),
    Number(state.fresh), state.requests, Number(state.result === 'cache')];
  return cacheExpiryPath + homeCacheFragment + fields.join('.');
}

export function cacheFromHomeFragment(hash) {
  if (!hash.startsWith(homeCacheFragment)) return null;
  const match = /^([01])\.([01])\.([01])\.([1-9][0-9]{0,15})\.([01])$/.exec(hash.slice(homeCacheFragment.length));
  if (!match) return null;
  return cacheState({
    origin: match[1] === '1' ? 'after' : 'before',
    stored: match[2] === '1' ? 'after' : 'before',
    fresh: match[3] === '1',
    requests: Number(match[4]),
    result: match[5] === '1' ? 'cache' : 'server',
  });
}

export function relatedExperimentHref(topic, state) {
  const question = topic === 'git' ? 'main' : 'update';
  const base = `/orbit/learn/${topic}/${question}`;
  if (topic === 'git') return state.commits ? `${base}#home-git=${state.commits}` : base;
  const fields = `${Number(state.document === 'after')}.${Number(state.indexed === 'after')}`;
  return fields === '0.0' ? base : `${base}#home-rag=${fields}`;
}

export function relatedFromHomeFragment(topic, hash) {
  if (topic === 'git') {
    const match = /^#home-git=([1-9][0-9]{0,15})$/.exec(hash);
    return match ? trustedState(topic, { commits: Number(match[1]) }) : null;
  }
  if (topic === 'rag') {
    const match = /^#home-rag=([01])\.([01])$/.exec(hash);
    return match ? trustedState(topic, { document: match[1] === '1' ? 'after' : 'before', indexed: match[2] === '1' ? 'after' : 'before' }) : null;
  }
  return null;
}

export function relatedHomeState(topic, entry) {
  return entry?.topic === topic ? trustedState(topic, entry.state) : null;
}

export class InvalidStarsError extends Error {}

function storedEntries(raw, { requireValid = false } = {}) {
  let entries;
  try {
    entries = JSON.parse(raw ?? '[]');
  } catch {
    throw new InvalidStarsError('Invalid stars JSON');
  }
  if (!Array.isArray(entries)) throw new InvalidStarsError('Invalid stars list');
  const unique = new Map();
  let damaged = false;
  for (const entry of entries) {
    const validQuestion = entry && topicIds.includes(entry.topic) && savedQuestionFor(entry.topic, entry.question);
    const state = validQuestion && trustedState(entry.topic, entry.state);
    const pageRequest = validQuestion === homeQuestions.cache;
    if (!state || (pageRequest && (!state.fresh || state.requests !== 1 || state.origin !== 'before' ||
        state.stored !== 'before' || state.result === 'idle'))) {
      if (requireValid) throw new InvalidStarsError('Invalid saved entry');
      damaged = true;
      continue;
    }
    unique.set(entry.topic + '/' + entry.question, { topic: entry.topic, question: entry.question, state });
  }
  return { entries: [...unique.values()], damaged };
}

export function updateEntry(entries, topic, question, state) {
  const next = [...entries.filter((entry) => entry.topic !== topic || entry.question !== question), { topic, question, state }];
  return storedEntries(JSON.stringify(next)).entries;
}

export function readSavedStars(storage) {
  try {
    const { entries, damaged } = storedEntries(storage().getItem(storageKey));
    if (damaged && entries.length === 0) return { entries, available: false };
    return damaged ? { entries, available: true, partial: true } : { entries, available: true };
  } catch {
    return { entries: [], available: false };
  }
}

export function savedStarForTopic(entries, topic, question) {
  const matches = entries.filter(entry => entry.topic === topic);
  return matches.find(entry => entry.question === question) ?? matches.at(-1);
}

function writableEntries(storage) {
  return storedEntries(storage.getItem(storageKey), { requireValid: true }).entries;
}

export function removeTopicStars(storage, topic) {
  const entries = writableEntries(storage);
  storage.setItem(storageKey, JSON.stringify(entries.filter(entry => entry.topic !== topic)));
}

export function saveStar(storage, topic, question, state) {
  const entries = writableEntries(storage);
  const saved = entries.find((entry) => entry.topic === topic && entry.question === question);
  if (JSON.stringify(saved?.state) === JSON.stringify(state)) return false;
  storage.setItem(storageKey, JSON.stringify(updateEntry(entries, topic, question, state)));
  return true;
}

const documents = {
  before: '개발 서버를 시작하려면 npm run dev를 실행하세요.',
  after: '개발 서버를 시작하려면 pnpm dev를 실행하세요.',
};

export function searchProject(version) {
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

export function gitPointers(state) {
  return { main: 'C1', feature: 'C' + (state.commits + 1) };
}
