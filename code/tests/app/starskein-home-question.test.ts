import { beforeAll, describe, expect, it } from 'vitest'
import { createHomeQuestionSearch } from '@/components/home/home-question-search'
import { homeQuestionCatalog } from '../../orbit-search/home-catalog.js'

let search: ReturnType<typeof createHomeQuestionSearch>

beforeAll(async () => {
  search = createHomeQuestionSearch(await homeQuestionCatalog())
})

describe('questions from the desktop home', () => {
  it.each([
    '브라우저에 주소를 입력하면 무슨 일이 생겨?',
    '웹 주소를 치고 엔터를 누르면 무슨 일이 일어나?',
    'URL 입력하고 나면 무슨 일이 벌어져?',
    'URL을 입력하면?',
    '웹사이트 주소를 치면 무슨 일이 생겨요?',
  ])('finds the address bar explanation for %s', query => {
    expect(search(query).explanation).toMatchObject({
      path: '/q/b1e8f5ab-4e72-4d9c-8bf8-e239b728463d',
      description: expect.stringContaining('DNS로 IP를 찾고'),
    })
  })

  it.each([
    '  DB 인덱스는 왜 빨라?  ',
    'DB인덱스는 왜 빨라?',
    '인덱스를 걸면 왜 조회가 빨라져?',
    '인덱스를 추가하면 왜 조회가 빨라요?',
  ])('explains why the index reduces reading for %s', query => {
    expect(search(query).explanation).toMatchObject({
      path: '/q/53f134dc-5a68-4e06-9ee0-775b21cd0fc7',
      description: 'B-Tree 계열 보조 인덱스는 키를 정렬해 따로 둔다. 조회 시에는 정렬된 상태를 이용해 전체 데이터를 다 훑지 않고 빠르게 찾을 수 있다.',
    })
  })

  it.each([
    ['DNS가 뭐예요?', 'DNS', '도메인 이름을 IP 주소로'],
    ['dns', 'DNS', '도메인 이름을 IP 주소로'],
    ['TCP는 뭐야?', 'TCP', '순서와 도착을 확인'],
    ['가비지컬렉션은 뭐예요?', 'GC', '메모리를 런타임이 알아서 회수'],
  ])('links %s to its published definition', (query, anchor, meaning) => {
    expect(search(query).explanation).toMatchObject({
      path: '/glossary#' + anchor,
      description: expect.stringContaining(meaning),
    })
  })

  it.each([
    'DNS 서버가 뭐야?', 'DNS 암호화를 켜면 어떻게 돼?', 'DNS를 설정하면?',
    'URL 단축은 어떻게 작동해?', '인덱스 쓰기는 왜 느려져?', '배열 인덱스는 왜 빨라?',
  ])('does not promote a familiar word to an answer for %s', query => {
    expect(search(query).explanation).toBeUndefined()
  })

  it.each(['인덱스 쓰기는 왜 느려져?', '인덱스 쓰기가 느린 이유는?'])(
    'finds both title terms without treating the reading excerpt as an answer for %s',
    query => {
      const result = search(query)
      expect(result.explanation).toBeUndefined()
      expect(result.entries).toContainEqual(expect.objectContaining({
        path: '/q/53f134dc-5a68-4e06-9ee0-775b21cd0fc7',
      }))
      expect(result.entries.every(entry => entry.title.includes('인덱스') && entry.title.includes('쓰기'))).toBe(true)
    },
  )

  it('offers close titles as material without treating them as a direct explanation', () => {
    const result = search('인덱스')
    expect(result.explanation).toBeUndefined()
    expect(result.entries.some(entry => entry.title.includes('인덱스'))).toBe(true)
    expect(search('웹 요청').entries.map(entry => entry.title)).toEqual(['웹 요청에서 DB 조회까지'])
  })

  it.each(['왜', '어떻게', '개발', '서버', '  ', '서버가', 'MCP가 뭐야?', '파이썬 딕셔너리는 정렬되나?', '서버 포르톨루카', '인덱스가 왜 느려져?', '인덱스 인덱스가 느려져?', 'DNS 암호화가 느려져?'])(
    'leaves %s unanswered with no unrelated fallback',
    query => expect(search(query)).toEqual({ entries: [], explanation: undefined }),
  )
})
