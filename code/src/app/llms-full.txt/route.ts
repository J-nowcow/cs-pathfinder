import { ensureSeeded } from '@/lib/db/bootstrap'
import { publicCatalog } from '@/lib/public-content/read'
import { renderLlmsFull } from '@/lib/seo/llms'
import { siteUrl } from '@/lib/site'

/** 해설 전문판. 반 MB쯤 되지만 읽는 쪽이 LLM이라 한 파일이 오히려 맞다 */
export const dynamic = 'force-dynamic'

export async function GET() {
  await ensureSeeded()
  const catalog = await publicCatalog(true)
  return new Response(renderLlmsFull(catalog, siteUrl().origin), {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      // Keep search results on canonical HTML while retrieval clients can read this file.
      'x-robots-tag': 'noindex, follow',
      'cache-control': 'private, no-store',
    },
  })
}
