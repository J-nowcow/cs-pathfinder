import { gzipSync } from 'node:zlib'
import learningPages from '../../data/learning-search.json'
import { describe, expect, it } from 'vitest'
import { publicSearchCatalog } from '../../orbit-search/catalog.js'
import { createSearch } from '../../orbit-search/src/search.js'
import { questionPath, staticBody, topics } from '../../orbit-search/src/app.js'

const catalog = publicSearchCatalog()
const search = createSearch(catalog)
const locations = (query: string) => search(query).entries.map(result => 'path' in result ? result.path : result.topic + '/' + result.question)

describe('public lab menu', () => {
  it('links to every public question once within its topic, with the experiment and explanation together', () => {
    const html = staticBody('/orbit/')
    const groups = [...html.matchAll(/<section class="topic-panel"[^>]+>([\s\S]*?)<\/section>/g)]
    const questionsByGroup = groups.map(([, group]) =>
      [...group.matchAll(/href="(\/orbit\/learn\/[^"]+)"/g)].map(([, href]) => href),
    )
    expect(questionsByGroup).toHaveLength(Object.keys(topics).length)
    for (const [topic, { questions: [intro, followUp] }] of Object.entries(topics)) {
      const [experiment, explanation] = [followUp, intro].map(({ id }) =>
        '/orbit/' + questionPath(topic, id).replace(/\/$/, ''),
      )
      expect(questionsByGroup).toContainEqual([experiment, explanation])
      expect(html.split(`href="${experiment}"`)).toHaveLength(2)
      expect(html.split(`href="${explanation}"`)).toHaveLength(2)
    }
    expect(html).toContain('href="#map"')
    expect([...html.matchAll(/href="(\/learn\/[^"]+)"/g)].map(([, href]) => href)).toEqual([
      '/learn/web-request', '/learn/db-connections', '/learn/engineer/concurrency', '/learn/cases', '/learn/resources',
    ])
  })
})

describe('public learning search', () => {
  it.each([
    ['웹요청', '/learn/web-request'],
    ['how does a web request work', '/learn/web-request'],
    ['isolation levels', '/learn/engineer/transactions'],
    ['웹 요청이 DB까지 어떻게 가나요?', '/learn/web-request'],
    ['요청이 서버까지 어떻게 가요', '/learn/web-request'],
    ['요청이 어떻게 서버까지 가', '/learn/web-request'],
    ['서버까지 요청은 어떻게 가나요', '/learn/web-request'],
    ['서버까지 웹 요청이 가는지', '/learn/web-request'],
    ['웹   요청 흐름', '/learn/web-request'],
    ['깃허브 이전', '/learn/cases/github-migration-2026'],
    ['깃허브를 이전했어요', '/learn/cases/github-migration-2026'],
    ['깃허브 이전하는 방법', '/learn/cases/github-migration-2026'],
    ['이전을 깃허브에서', '/learn/cases/github-migration-2026'],
    ['GitHub', '/learn/cases/github-migration-2026'],
    ['디비   연결', '/learn/db-connections'],
    ['connection POOL', '/learn/db-connections'],
    ['동시성 제어', '/learn/engineer/concurrency'],
    ['JiRA', '/learn/jira'],
    ['정처기', '/learn/certificate'],
    ['사례 연습', '/learn/cases/github-migration-2026'],
    ['CS 용어', '/glossary'],
    ['EVM', '/learn/pmp/n35'],
    ['sql join', '/learn/certificate/joins'],
    ['what are SQL joins', '/learn/certificate/joins'],
    ['SQL조인', '/learn/certificate/joins'],
    ['SQL이 뭐야', '/learn/certificate/sql-basics'],
    ['DML', '/learn/certificate/sql-basics'],
    ['생성형 AI', '/learn/engineer/rag'],
    ['CPM 계산', '/learn/pmp/n44'],
    ['지라란 무엇인가요?', '/learn/jira'],
    ['깃은 뭐야', 'git/intro'],
    ['캐시는 왜 빨라요?', 'cache/intro'],
    ['캐시 원리가 뭐야', 'cache/intro'],
    ['회귀 테스트', '/learn/certificate/test-oracle-regression'],
    ['JavaScript 예외 처리', '/learn/certificate/synchronous-exception-flow'],
    ['컨테이너와 선언적 운영', '/learn/engineer/containers'],
    ['캐시', 'cache/intro'],
    ['cache expiry', 'cache/expiry'],
    ['Git', 'git/intro'],
    ['feature에서 커밋하면 main도 움직여?', 'git/main'],
    ['ＲＡＧ', 'rag/intro'],
    ['RAG 문서 갱신', 'rag/update'],
  ])('orders %s by its closest existing destination', (query, expected) => {
    expect(locations(query)[0]).toBe(expected)
  })

  it('indexes each home question and its original public question in the same place', () => {
    for (const [topic, { questions }] of Object.entries(topics)) {
      for (const { id, text, homeText } of questions) {
        expect(locations(text)[0]).toBe(topic + '/' + id)
        if (homeText) expect(locations(homeText)[0]).toBe(topic + '/' + id)
      }
    }
  })

  it.each(['RAG', 'AI가 옛날 답을 해요', '문서를 고쳤는데, AI는 왜 옛날 답을 할까?'])(
    'finds the document update question in the first three results for %s', query => {
      expect(locations(query).slice(0, 3)).toContain('rag/update')
    },
  )

  it.each(['', '?', '개념 질문', '공부 자료', '개념은'])('offers a narrower query for %j', query => {
    expect(search(query)).toEqual({ state: 'prompt', entries: [] })
  })

  it('does not let repeated weak terms turn a mention into a match', () => {
    expect(search('보관 보관').entries).toEqual([])
  })

  it.each(['캐시 충돌 방지', 'Jira 관리자 권한 복구', '동시성 잠금 공격 복제', '라이다 오차 보정', '비공개 답안', '서', '가', '웹 요청 건축', '깃허브 배우 이전', '깃허브를 우회했어요', '요청이 어떻게 화성까지 가', '서버실로 가'])('avoids invented matches for %s', query => {
    expect(search(query)).toEqual({ state: 'empty', entries: [] })
  })

  it('keeps an allowlist of unique public destinations and a small metadata-only payload', () => {
    expect(new Set(catalog.map(page => page.path)).size).toBe(catalog.length)
    expect(catalog.every(page => /^\/(learn\/[a-z0-9/-]+|glossary)$/.test(page.path))).toBe(true)
    const directory = catalog.filter(page => !('terms' in page))
    expect(directory.length).toBeGreaterThan(90)
    expect(directory.every(page => Object.keys(page).sort().join() === 'collection,kind,path,title')).toBe(true)
    expect(directory.every(page => learningPages.some(source => source.article && source.path === page.path && source.title === page.title))).toBe(true)
    const articlePaths = new Set(learningPages.filter(page => page.article).map(page => page.path))
    expect(catalog.filter(page => articlePaths.has(page.path)).every(page => !('description' in page))).toBe(true)
    expect(gzipSync(JSON.stringify(catalog)).byteLength).toBeLessThan(8192)
  })

  it('keeps the standalone lab limited to the existing questions', () => {
    expect(createSearch([])('웹 요청').entries).toEqual([])
    expect(createSearch([])('Git').entries[0]).toMatchObject({ kind: 'question', topic: 'git' })
  })
})
