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

export const topicIds = Object.keys(topics);
export const storageKey = 'orbit.observe.stars.v1';
export const questionFor = (topic, id) => topics[topic]?.questions.find((question) => question.id === id);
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

export class InvalidStarsError extends Error {}

function storedEntries(raw) {
  let entries;
  try {
    entries = JSON.parse(raw ?? '[]');
  } catch {
    throw new InvalidStarsError('Invalid stars JSON');
  }
  if (!Array.isArray(entries)) throw new InvalidStarsError('Invalid stars list');
  const unique = new Map();
  for (const entry of entries) {
    if (!entry || !topicIds.includes(entry.topic) || !questionFor(entry.topic, entry.question)) continue;
    const state = trustedState(entry.topic, entry.state);
    if (state) unique.set(entry.topic + '/' + entry.question, { topic: entry.topic, question: entry.question, state });
  }
  return [...unique.values()];
}

export function updateEntry(entries, topic, question, state) {
  return storedEntries(JSON.stringify([...entries.filter((entry) => entry.topic !== topic || entry.question !== question), { topic, question, state }]));
}

export function readSavedStars(storage) {
  try {
    return { entries: storedEntries(storage().getItem(storageKey)), available: true };
  } catch {
    return { entries: [], available: false };
  }
}

export function saveStar(storage, topic, question, state) {
  const entries = storedEntries(storage.getItem(storageKey));
  const saved = entries.find((entry) => entry.topic === topic && entry.question === question);
  if (JSON.stringify(saved?.state) === JSON.stringify(state)) return false;
  storage.setItem(storageKey, JSON.stringify(updateEntry(entries, topic, question, state)));
  return true;
}
