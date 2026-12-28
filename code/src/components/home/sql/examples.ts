import type { CheckedStudy } from '../applied-study-checks'
import type { SqlRequest } from '../../../../public/starskein-sql/engine.mjs'

export type SqlExampleId = 'join' | 'transaction' | 'aggregate' | 'index'
export type SqlExample = {
  title: string
  goal: string
  predict: string
  compare: string
  labels: string[]
  request: SqlRequest
}

const joinSeed = `CREATE TABLE members (id INTEGER PRIMARY KEY, name TEXT);
CREATE TABLE orders (id INTEGER PRIMARY KEY, member_id INTEGER);
INSERT INTO members VALUES (5, '민지'), (6, '현수'), (7, '지우');
INSERT INTO orders VALUES (101, 5), (102, 5), (103, 6);`

export const sqlExamples: Record<SqlExampleId, SqlExample> = {
  join: {
    title: '조인과 중복 행',
    goal: '회원 한 명에게 주문이 여러 건 있거나 없을 때, 두 조인이 어떤 행을 남기는지 비교해요.',
    predict: '예: INNER JOIN과 LEFT JOIN은 각각 몇 행일까요? 주문이 없는 회원은 어떻게 표시될까요?',
    compare: '조인은 조건을 만족하는 행을 쌍으로 만들어요. LEFT JOIN은 주문과 짝을 이루지 못한 회원도 남겨요. 회원 번호와 주문 번호를 한 쌍씩 비교해 보세요.',
    labels: ['두 조인 비교'],
    request: {
      seed: joinSeed,
      cases: [{
        sql: `SELECT m.id AS member, o.id AS order_id
FROM members AS m INNER JOIN orders AS o ON m.id = o.member_id
ORDER BY m.id, o.id;

SELECT m.id AS member, o.id AS order_id
FROM members AS m LEFT JOIN orders AS o ON m.id = o.member_id
ORDER BY m.id, o.id;`,
      }],
    },
  },
  transaction: {
    title: '트랜잭션과 커밋',
    goal: '첫 기록을 쓴 뒤 멈춰요. 두 기록을 한 번에 커밋하는 SQL과 첫 기록을 따로 커밋하는 SQL을 비교해요.',
    predict: '예: 각 경우에 A가 남을까요? B를 쓰는 문장도 실행될까요?',
    compare: 'COMMIT은 그 시점까지 쓴 내용을 확정해요. 멈춘 시점까지 실행한 문장에 COMMIT이 있는지 비교해 보세요.',
    labels: ['두 기록을 함께 확정', '첫 기록을 따로 확정'],
    request: {
      seed: 'CREATE TABLE ledger (entry TEXT PRIMARY KEY);',
      cases: [{
        sql: `BEGIN;
INSERT INTO ledger VALUES ('A');
INSERT INTO ledger VALUES ('B');
COMMIT;`,
        stopAfter: 2,
        observe: 'SELECT entry FROM ledger ORDER BY entry;',
      }, {
        sql: `BEGIN;
INSERT INTO ledger VALUES ('A');
COMMIT;
BEGIN;
INSERT INTO ledger VALUES ('B');
COMMIT;`,
        stopAfter: 3,
        observe: 'SELECT entry FROM ledger ORDER BY entry;',
      }],
    },
  },
  aggregate: {
    title: 'GROUP BY와 집계',
    goal: '회원별로 묶고 COUNT(*)와 COUNT(주문 번호)가 각각 무엇을 세는지 비교해요.',
    predict: '예: 주문이 없는 회원의 두 COUNT 값은 같을까요?',
    compare: 'COUNT(*)는 행을 모두 세고 COUNT(열 이름)은 그 열이 NULL인 행을 빼고 세요. 주문이 없는 회원의 두 값을 비교해 보세요.',
    labels: ['회원별 집계'],
    request: {
      seed: joinSeed,
      cases: [{
        sql: `SELECT m.id AS member, COUNT(*) AS joined_rows,
       COUNT(o.id) AS orders
FROM members AS m LEFT JOIN orders AS o ON m.id = o.member_id
GROUP BY m.id
ORDER BY m.id;`,
      }],
    },
  },
  index: {
    title: '인덱스와 실행 계획',
    goal: '같은 조건으로 주문을 찾을 때 인덱스를 만들기 전과 만든 뒤의 계획을 비교해요.',
    predict: '예: 인덱스를 추가하면 조회한 행과 detail 열 중 무엇이 바뀔까요?',
    compare: '실행 계획을 보면 SQLite가 행을 어떻게 찾는지 알 수 있어요. detail 열에서 SCAN과 SEARCH를 찾아보고, 실제 조회 결과도 비교해 보세요.',
    labels: ['인덱스 추가 전후'],
    request: {
      seed: joinSeed,
      cases: [{
        sql: `EXPLAIN QUERY PLAN SELECT id FROM orders WHERE member_id = 5 ORDER BY id;
SELECT id FROM orders WHERE member_id = 5 ORDER BY id;
CREATE INDEX orders_member ON orders(member_id);
EXPLAIN QUERY PLAN SELECT id FROM orders WHERE member_id = 5 ORDER BY id;
SELECT id FROM orders WHERE member_id = 5 ORDER BY id;`,
      }],
    },
  },
}

const database = /\b(?:sql|db|rdbms|sqlite|postgres(?:ql)?|mysql|mariadb|database)\b|데이터\s*베이스/i
const join = /조인|\b(?:(?:inner|left|right|cross|full|outer)\s+)?join\b(?!\s*\()/i
const transaction = /트랜잭션|\btransactions?\b/i

export function exampleForQuestion(question: string, answer = '', previousQuestion?: string): SqlExampleId | undefined {
  const explicitDatabase = database.test(question)
  const sqlContext = explicitDatabase || /\b(?:select|table)\b|테이블|쿼리/i.test(question)
  const otherContext = /\b(?:pandas|polars|pyspark|python|javascript|typescript|graphql|css|numpy)\b|파이썬|자바\s*스크립트|배열|문자열|리스트|펀드|주가|색인\s*펀드|z-index/i.test(question)
  if (otherContext && !explicitDatabase) return

  if (/\bgroup\s+by\b|\bcount\s*\(\s*\*\s*\)/i.test(question)
    || (sqlContext && /\bhaving\b|\b(?:count|sum|avg|min|max)\s*\(|집계|그룹화/i.test(question))) return 'aggregate'
  if (/\b(?:explain\s+(?:query\s+plan|select)|(?:create\s+(?:unique\s+)?|drop\s+)index)\b/i.test(question)
    || (sqlContext && /\b(?:explain|indexes|indices|index)\b|인덱스|실행\s*계획/i.test(question))) return 'index'
  if (!sqlContext && /카드\s*결제|결제\s*승인|블록체인|\bblockchain\b/i.test(question)) return
  if (transaction.test(question)
    || (/커밋|롤백|\b(?:commit|rollback)\b/i.test(question) && (sqlContext || transaction.test(answer)))) return 'transaction'
  if (/조인|\b(?:inner|left|right|cross|full|outer)\s+join\b/i.test(question)
    || (sqlContext && join.test(question))) return 'join'
  if (/왼쪽|오른쪽|\b(?:left|right)\b/i.test(question)
    && /키|일치|주문|\b(?:key|row|match)\w*\b/i.test(question) && join.test(previousQuestion ?? answer)) return 'join'
}

export function replaySavedStudy(study: CheckedStudy): SqlExample {
  const example = sqlExamples[study.kind]
  const literal = (value: string) => "'" + value.replaceAll("'", "''") + "'"
  if (study.kind === 'transaction') {
    return { ...example, predict: '어느 경우에 첫 기록이 남을까요? 둘째 기록을 쓰는 문장도 실행될까요?',
      request: {
        ...example.request,
        cases: example.request.cases.map(item => ({
          ...item,
          sql: item.sql.replaceAll("'A'", () => literal(study.first)).replaceAll("'B'", () => literal(study.second)),
        })),
      },
    }
  }
  const inserts = (table: string, keys: string[]) => keys.map((key, i) => `INSERT INTO ${table} VALUES (${i + 1}, ${literal(key)});`).join('\n')
  return {
    ...example,
    goal: `왼쪽 표 ‘${study.left}’와 오른쪽 표 ‘${study.right}’의 일치하는 키를 연결해요. 두 조인이 남긴 행 번호를 비교해요.`,
    predict: 'INNER JOIN과 LEFT JOIN은 각각 몇 행일까요? 오른쪽에 짝이 없는 행은 어떻게 표시될까요?',
    compare: '두 조인 모두 키가 같은 행을 한 쌍씩 남겨요. LEFT JOIN은 오른쪽에 짝이 없는 행도 남겨요. 왼쪽 행 번호와 오른쪽 행 번호를 비교해 보세요.',
    request: {
      seed: `CREATE TABLE lhs (id INTEGER PRIMARY KEY, join_key TEXT);
CREATE TABLE rhs (id INTEGER PRIMARY KEY, join_key TEXT);
${inserts('lhs', study.leftKeys)}
${inserts('rhs', study.rightKeys)}`,
      cases: [{
        sql: ['INNER', 'LEFT'].map(kind => `SELECT l.id AS left_row, r.id AS right_row
FROM lhs AS l ${kind} JOIN rhs AS r ON l.join_key = r.join_key
ORDER BY l.id, r.id;`).join('\n\n'),
      }],
    },
  }
}
