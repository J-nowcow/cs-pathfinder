import { publicRoots } from '@/lib/public-content/read'

/**
 * 루트 질문 목록. 홈이 쓴다.
 *
 * 계획 3에서 매일 발행이 붙으면 오늘의 질문이 여기 함께 잡힌다.
 */
export async function GET(): Promise<Response> {

  return Response.json(
    { roots: await publicRoots() },
    { headers: { 'cache-control': 'private, no-store' } },
  )
}
