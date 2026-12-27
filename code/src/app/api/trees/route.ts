import { ensureSeeded } from '@/lib/db/bootstrap'
import { listTrees, BOARD_PAGE_SIZE } from '@/lib/db/trees'
import { asCategory } from '@/lib/tree/categories'
import type { SortMode } from '@/lib/tree/cursor'

export async function GET(request: Request): Promise<Response> {
  await ensureSeeded()

  const params = new URL(request.url).searchParams

  // 모르는 정렬값은 최신으로 떨어뜨린다. 400을 주면 주소를 손댄 사람에게
  // 빈 화면이 남는데, 게시판에서 그건 고장으로 읽힌다
  const sort: SortMode = params.get('sort') === 'popular' ? 'popular' : 'recent'

  const page = await listTrees({
    sort,
    category: asCategory(params.get('category')),
    cursor: params.get('cursor'),
    limit: BOARD_PAGE_SIZE,
  })

  return Response.json(page, {
    headers: { 'cache-control': 'public, max-age=15, must-revalidate' },
  })
}
