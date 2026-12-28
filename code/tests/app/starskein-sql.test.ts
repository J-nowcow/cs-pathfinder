import initialize from '@sqlite.org/sqlite-wasm'
import { beforeAll, describe, expect, it } from 'vitest'
import { runPractice } from '../../public/starskein-sql/engine.mjs'
import { exampleForQuestion, replaySavedStudy, sqlExamples } from '../../src/components/home/sql/examples'

let sqlite: Awaited<ReturnType<typeof initialize>>
beforeAll(async () => { sqlite = await initialize() })

describe('SQLite practice', () => {
  it('uses SQLite join pairs, aggregation and index plans', () => {
    const join = runPractice(sqlite, sqlExamples.join.request).cases[0].results
    expect(join[0].rows).toEqual([[5n, 101n], [5n, 102n], [6n, 103n]])
    expect(join[1].rows).toEqual([...join[0].rows, [7n, null]])
    const group = runPractice(sqlite, sqlExamples.aggregate.request).cases[0].results[0]
    expect(group.rows).toEqual([[5n, 2n, 2n], [6n, 1n, 1n], [7n, 1n, 0n]])
    const plan = runPractice(sqlite, sqlExamples.index.request).cases[0].results
    expect(plan[0].rows[0][3]).toBe('SCAN orders')
    expect(plan[3].rows[0][3]).toContain('SEARCH orders USING COVERING INDEX orders_member')
    expect(plan[1].rows).toEqual(plan[4].rows)
  })

  it('observes actual rows after the requested stop, rolling back only open transactions', () => {
    const recipe = sqlExamples.transaction.request
    const [open, committed] = runPractice(sqlite, recipe).cases
    expect(open).toMatchObject({ stopped: true, rolledBack: true, observations: [{ rows: [] }] })
    expect(committed).toMatchObject({ stopped: true, rolledBack: false, observations: [{ rows: [['A']] }] })
    const [both, secondOpen] = runPractice(sqlite, {
      seed: recipe.seed,
      cases: [{ ...recipe.cases[0], stopAfter: 4 }, { ...recipe.cases[1], stopAfter: 5 }],
    }).cases
    expect(both.observations[0].rows).toEqual([['A'], ['B']])
    expect(secondOpen.rolledBack).toBe(true)
    expect(secondOpen.observations[0].rows).toEqual([['A']])
  })

  it('replays saved practice data and never needs a per-concept result function', () => {
    const saved = replaySavedStudy({
      version: 2, kind: 'join', left: '왼쪽', right: '오른쪽',
      leftKeys: ['KEY', 'KEY', 'NONE'], rightKeys: ['KEY'],
    })
    expect(runPractice(sqlite, saved.request).cases[0].results[1].rows).toEqual([[1n, 1n], [2n, 1n], [3n, null]])
    const seed = "CREATE TABLE t(id INTEGER, name TEXT); INSERT INTO t VALUES (1,'x;y'),(2,'z');"
    const cases = [
      { sql: "UPDATE t SET name='new' WHERE id=1; DELETE FROM t WHERE id=2; SELECT * FROM t;" },
      { sql: "SELECT * FROM t ORDER BY id; SELECT 9223372036854775807 AS big, 'a'||char(0)||'b' AS text;" },
    ]
    const [modified, fresh] = runPractice(sqlite, { seed, cases }).cases
    expect(modified.results.map(item => item.changes)).toEqual([1, 1, 0])
    expect(modified.results[2].rows).toEqual([[1n, 'new']])
    expect(fresh.results[0].rows).toEqual([[1n, 'x;y'], [2n, 'z']])
    expect(fresh.results[1].rows).toEqual([[9223372036854775807n, 'a\0b']])
  })

  it('restricts SQL capabilities and reports SQLite errors, location and output limits', () => {
    const seed = 'CREATE TABLE ledger(id INTEGER PRIMARY KEY);'
    for (const sql of [
      "/* comment */ ATTACH DATABASE 'file:private.db?vfs=opfs' AS other;",
      'VACUUM INTO \'copy.sqlite\';', 'PRAGMA writable_schema=ON;', 'SELECT * FROM pragma_table_info(\'ledger\');',
      'CREATE TEMP TABLE hidden(x);', 'CREATE VIRTUAL TABLE ext USING fts5(x);', 'UPDATE sqlite_schema SET sql=NULL;',
      "SELECT LOAD_EXTENSION('lib');", 'SELECT randomblob(999999999);',
    ]) expect(runPractice(sqlite, { seed, cases: [{ sql }] }).cases[0].error?.number, sql).toBe(1)
    const [invalid, denied] = runPractice(sqlite, { seed, cases: [
      { sql: 'SELECT 1; SELECT unknown FROM ledger;' },
      { sql: 'SELECT 1;', observe: 'DELETE FROM ledger;' },
    ] }).cases
    expect(invalid.error).toMatchObject({ phase: 'sql', number: 2, code: 1, detail: 'no such column: unknown' })
    expect(invalid.results[0].rows).toEqual([[1n]])
    expect(denied.error).toMatchObject({ phase: 'observe', message: 'not-allowed' })
    const recurse = 'WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n) '
    expect(runPractice(sqlite, { seed, cases: [{ sql: recurse + 'SELECT i FROM n;' }] }).cases[0].error?.message).toBe('row-limit')
    expect(runPractice(sqlite, { seed, cases: [{ sql: 'SELECT 1;'.repeat(25) }] }).cases[0].error?.message).toBe('statement-limit')
  })
})

describe('SQL practice suggestions', () => {
  it('routes clear SQL questions and a contextual join follow-up', () => {
    expect(exampleForQuestion('GROUP BY와 HAVING은 어떻게 달라?')).toBe('aggregate')
    expect(exampleForQuestion('DB 테이블에서 집계하려면?')).toBe('aggregate')
    expect(exampleForQuestion('EXPLAIN QUERY PLAN은 뭐야?')).toBe('index')
    expect(exampleForQuestion('DB 인덱스를 추가하면 어떻게 돼?')).toBe('index')
    expect(exampleForQuestion('CREATE INDEX는 언제 써?')).toBe('index')
    expect(exampleForQuestion('트랜잭션이 뭐야?')).toBe('transaction')
    expect(exampleForQuestion('SQL에서 BEGIN과 ROLLBACK은 언제 써?')).toBe('transaction')
    expect(exampleForQuestion('그럼 오른쪽 표에 같은 키로 두 행이 있으면?', '두 쌍이 나와요.', 'LEFT JOIN이 뭐야?')).toBe('join')
    expect(exampleForQuestion('그럼 오른쪽 표에 같은 키로 두 행이 있으면?', 'SQL의 LEFT JOIN과 비슷해요.', '엑셀 피벗 테이블을 만들려면?')).toBeUndefined()
  })

  it('does not let a tangential SQL answer override a non-SQL question', () => {
    for (const question of [
      '자바스크립트 배열의 인덱스는 왜 0부터 시작해?',
      'CSS z-index가 왜 적용되지 않아?',
      '인덱스 펀드가 뭐야?',
      'pandas group by는 뭐야?',
      '설문 응답을 집계하려면?',
      '카드 결제 트랜잭션이 취소됐어',
      '파이썬 문자열 join 함수는 어떻게 써?',
      '팀의 다음 분기 실행 계획은 어떻게 써?',
      '왜 늦게 답해?',
    ]) expect(exampleForQuestion(question, 'SQL에서 LEFT JOIN이나 인덱스, 트랜잭션을 쓰는 경우도 있어요.'), question).toBeUndefined()
  })
})
