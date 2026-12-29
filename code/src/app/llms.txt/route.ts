import { ensureSeeded } from '@/lib/db/bootstrap'
import { kstToday } from '@/lib/daily/date'
import { byPublication } from '@/lib/public-content/derived'
import { getPublicContent, projectedCatalog, sourceCatalog } from '@/lib/public-content/read'
import { renderLlms } from '@/lib/seo/llms'
import { siteUrl } from '@/lib/site'

/**
 * LLM용 사이트 안내판. 무엇을 왜 내보내는지는 `lib/seo/llms.ts`에 있다.
 *
 * rss와 같은 이유로 `force-dynamic`이다 — 매일 발행되는데 빌드 시점에
 * 굳으면 다음 배포까지 옛 목록이 나간다.
 */
export const dynamic = 'force-dynamic'

const render = byPublication((snapshot, date) => renderLlms(projectedCatalog(snapshot, false, date), siteUrl().origin))

async function liveDocument() {
  await ensureSeeded()
  return renderLlms(await sourceCatalog(false), siteUrl().origin)
}

export async function GET() {
  const snapshot = await getPublicContent()
  return new Response(snapshot ? render(snapshot, kstToday()) : await liveDocument(), {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      // Keep search results on canonical HTML while retrieval clients can read this file.
      'x-robots-tag': 'noindex, follow',
      'cache-control': 'private, no-store',
    },
  })
}
