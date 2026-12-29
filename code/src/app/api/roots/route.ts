import { byPublication } from '@/lib/public-content/derived'
import { getPublicContent, projectedRoots, sourceRoots } from '@/lib/public-content/read'

const render = byPublication((snapshot) => JSON.stringify({ roots: projectedRoots(snapshot) }))

/**
 * 루트 질문 목록. 홈이 쓴다.
 *
 * 계획 3에서 매일 발행이 붙으면 오늘의 질문이 여기 함께 잡힌다.
 */
export async function GET(): Promise<Response> {
  const snapshot = await getPublicContent()
  const body = snapshot ? render(snapshot) : JSON.stringify({ roots: await sourceRoots() })
  return new Response(body, {
    headers: { 'content-type': 'application/json', 'cache-control': 'private, no-store' },
  })
}
