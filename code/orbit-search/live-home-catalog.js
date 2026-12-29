import pages from '../data/learning-search.json' with { type: 'json' };
import { GLOSSARY } from '../data/glossary.ts';
import { publicSearchCatalog } from './catalog.js';

const browserAddress = '브라우저에 URL을 입력하면 어떤 과정을 거치는가?';
const indexReads = '인덱스 생성 시 조회 성능과 쓰기 성능의 트레이드오프는 무엇인가?';
const csAliases = new Map([
  [browserAddress, ['브라우저 주소 입력', '웹 주소 입력', '웹사이트 주소 입력', '주소창 URL 입력',
    '주소창 주소 입력', '주소창 입력', 'URL 입력', '브라우저 URL 입력']],
  ['DNS 조회는 어떤 순서로 도는가?', ['DNS 조회', '도메인 주소 조회']],
  [indexReads, ['DB 인덱스 성능', '데이터베이스 인덱스 성능', '인덱스 조회 성능',
    '인덱스 설정 조회 성능', 'DB 인덱스 설정 조회 성능']],
]);
const excerptsByTitle = new Map([
  [indexReads, [/^B-Tree 계열 보조 인덱스는 [^.]+\./mu, /조회 시에는 [^.]+\./u]],
]);
const glossaryAliases = new Map([['DNS', []], ['TCP', []], ['GC', ['가비지 컬렉션']]]);

export function excerptFor(title, source, lead) {
  const patterns = excerptsByTitle.get(title);
  if (patterns) {
    const sentences = patterns.map(pattern => source.match(pattern)?.[0]);
    return sentences.every(Boolean) ? sentences.join(' ') : undefined;
  }
  const plain = lead && !/^[\s#|>*`-]|^\d+\./u.test(lead) && !/\]\(|https?:/u.test(lead);
  return plain ? lead.replace(/[*`]/gu, '').replace(/\s+/gu, ' ') : undefined;
}

export function staticHomeCatalog() {
  const metadata = new Map(pages.map(entry => [entry.path, entry.description]));
  const lessons = publicSearchCatalog().map(entry => ({
    ...entry,
    description: metadata.get(entry.path) || entry.description,
    terms: entry.path === '/learn/certificate/indexes'
      ? [...(entry.terms ?? []), 'DB 인덱스', 'database index', '인덱스 조회'] : entry.terms,
  }));
  const definitions = GLOSSARY.filter(entry => glossaryAliases.has(entry.term)).map(entry => ({
    path: '/glossary#' + entry.term, title: entry.term, kind: 'reading', collection: '용어 사전',
    description: entry.short, providesExplanation: true, terms: glossaryAliases.get(entry.term),
  }));
  return [...lessons, ...definitions];
}

export function questionEntry(path, title, description) {
  return { path, title, kind: 'reading', collection: 'CS 질문 해설',
    description, providesExplanation: description ? true : undefined, terms: csAliases.get(title),
    relatedExperiment: title === browserAddress
      ? { path: '/learn/web-request', label: '웹 요청 실험하기' } : undefined };
}

export function liveHomeCatalog(entries) {
  const questions = entries.map(({ id, question, body = '' }) =>
    questionEntry('/q/' + id, question, excerptFor(question, body, body.split(/\r?\n\r?\n/u)[0])));
  return [...staticHomeCatalog(), ...new Map(questions.map(entry => [entry.path, entry])).values()];
}
