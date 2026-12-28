import { readFile, readdir } from 'node:fs/promises';
import pages from '../data/learning-search.json' with { type: 'json' };
import { GLOSSARY } from '../data/glossary.ts';
import origins from '../site-origins.json' with { type: 'json' };
import { publicSearchCatalog } from './catalog.js';

const questionsFile = new URL('../../cs/questions.md', import.meta.url);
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
const explanations = new URL('../../cs/explanations/', import.meta.url);

function excerptFor(title, source, lead) {
  const patterns = excerptsByTitle.get(title);
  if (patterns) {
    const sentences = patterns.map(pattern => source.match(pattern)?.[0]);
    return sentences.every(Boolean) ? sentences.join(' ') : undefined;
  }
  const plain = lead && !/^[\s#|>*`-]|^\d+\./u.test(lead) && !/\]\(|https?:/u.test(lead);
  return plain ? lead.replace(/[*`]/gu, '').replace(/\s+/gu, ' ') : undefined;
}

export async function homeQuestionCatalog() {
  // Only titles and destinations in the published index may point to CS explanations.
  const published = await readFile(questionsFile, 'utf8');
  const allowedOrigins = new Set(Object.values(origins));
  const readouts = await readdir(explanations, { recursive: true, withFileTypes: true });
  const excerpts = new Map(await Promise.all(readouts.filter(file =>
    file.isFile() && /^\d+-.+\.md$/u.test(file.name),
  ).map(async file => {
    const source = await readFile(file.parentPath + '/' + file.name, 'utf8');
    const [heading, , paragraph] = source.trim().split(/\r?\n\r?\n/u, 3);
    const title = heading.replace(/^# /u, '');
    return [title, excerptFor(title, source, paragraph)];
  })));
  const questions = [...published.matchAll(/^- \[([^\n]+?)\]\((https:\/\/[^\s]+?\/q\/[a-f0-9-]{36})\)/gmu)]
    .flatMap(([, title, href]) => {
      const url = new URL(href);
      if (!allowedOrigins.has(url.origin)) return [];
      const description = excerpts.get(title);
      return [{ path: url.pathname, title, kind: 'reading', collection: 'CS 질문 해설',
        description, providesExplanation: description ? true : undefined, terms: csAliases.get(title),
        relatedExperiment: title === browserAddress
          ? { path: '/learn/web-request', label: '웹 요청 실험하기' } : undefined }];
    });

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
  return [...lessons, ...definitions, ...new Map(questions.map(entry => [entry.path, entry])).values()];
}
