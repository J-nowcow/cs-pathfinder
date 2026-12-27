import { describe, it, expect, beforeEach } from 'vitest'
import { getDb, truncateAll } from '@/lib/db/client'
import { insertNode } from '@/lib/expand/nodes'
import { createSharedTree } from '@/lib/db/trees'
import { kstToday } from '@/lib/daily/date'

const { GET } = await import('@/app/api/trees/route')

function req(query = '') {
  return new Request(`http://localhost/api/trees${query}`)
}

async function seed(question: string, category: string, publishDate?: string) {
  const id = await insertNode({
    identityScope: 'network',
    normalizedQuestion: question,
    body: '해설',
    primaryCategory: category,
    status: 'ready',
    origin: 'on_demand',
  })
  if (publishDate) {
    const db = await getDb()
    await db.query(
      `insert into tree (slug, title, kind, category, root_node_id, publish_date, published_at)
       values ($1, $2, 'daily', $3, $4, $5::date, $5::date - interval '2 hours')`,
      [`daily-${publishDate}`, question, category, id, publishDate],
    )
    return
  }
  await createSharedTree({
    snapshot: { rootNodeId: id, rows: [{ tempId: 'r', nodeId: id, parentTempId: null, position: 0 }] },
  })
}

describe('GET /api/trees', () => {
  beforeEach(truncateAll)

  it('lists published maps through today and excludes link-only and future maps', async () => {
    await seed('첫 질문은?', '네트워크', '2020-01-01')
    await seed('둘째 질문은?', '운영체제', kstToday())
    await seed('직접 링크에서 여는 질문은?', '네트워크')
    await seed('미래 질문은?', '운영체제', '2099-12-31')

    const body = await (await GET(req())).json()
    expect(body.trees).toHaveLength(2)
    expect(body.trees[0].title).toBe('둘째 질문은?')
    expect(body.trees.map((tree: { publishDate: string }) => tree.publishDate)).toEqual([kstToday(), '2020-01-01'])
    expect(body.trees[1].publishedAt).toBe('2019-12-31T22:00:00.000Z')
  })

  it('filters by category', async () => {
    await seed('첫 질문은?', '네트워크', '2020-01-01')
    await seed('둘째 질문은?', '운영체제', '2020-01-02')

    const body = await (await GET(req('?category=운영체제'))).json()
    expect(body.trees).toHaveLength(1)
    expect(body.trees[0].category).toBe('운영체제')
  })

  it('shows everything when the category is not one we know', async () => {
    // 오타 하나에 빈 게시판을 보여주면 고장으로 읽힌다
    await seed('첫 질문은?', '네트워크', '2020-01-01')
    const body = await (await GET(req('?category=없는분류'))).json()
    expect(body.trees).toHaveLength(1)
  })

  it('falls back to recent when the sort is not one we know', async () => {
    await seed('첫 질문은?', '네트워크', '2020-01-01')
    const res = await GET(req('?sort=이상한값'))
    expect(res.status).toBe(200)
    expect((await res.json()).trees).toHaveLength(1)
  })

  it('accepts the popular sort', async () => {
    await seed('첫 질문은?', '네트워크', '2020-01-01')
    const res = await GET(req('?sort=popular'))
    expect(res.status).toBe(200)
  })

  it('survives a cursor somebody typed by hand', async () => {
    await seed('첫 질문은?', '네트워크', '2020-01-01')
    const res = await GET(req('?cursor=%2F%2Fnot-a-cursor'))
    expect(res.status).toBe(200)
    expect((await res.json()).trees).toHaveLength(1)
  })

  it('is publicly cacheable but only briefly', async () => {
    const cc = (await GET(req())).headers.get('cache-control') ?? ''
    expect(cc).toContain('public')
    expect(cc).toContain('must-revalidate')
    expect(cc).not.toContain('stale-while-revalidate')

    const maxAge = Number(/max-age=(\d+)/.exec(cc)?.[1] ?? '9999')
    expect(maxAge).toBeLessThanOrEqual(60)
  })

  it('returns an empty page rather than an error when there are only link-only maps', async () => {
    await seed('직접 링크에서 여는 질문은?', '네트워크')
    const body = await (await GET(req())).json()
    expect(body).toEqual({ trees: [], nextCursor: null })
  })
})
