import { ensureSeeded } from '@/lib/db/bootstrap'
import { byPublication } from '@/lib/public-content/derived'
import { getPublicContent, sourceCatalog } from '@/lib/public-content/read'
import { renderLlmsFull } from '@/lib/seo/llms'
import { siteUrl } from '@/lib/site'

/** 해설 전문판. 반 MB쯤 되지만 읽는 쪽이 LLM이라 한 파일이 오히려 맞다 */
export const dynamic = 'force-dynamic'

const render = byPublication((snapshot) => renderLlmsFull(snapshot.catalog, siteUrl().origin))

async function liveDocument() {
  await ensureSeeded()
  return renderLlmsFull(await sourceCatalog(true), siteUrl().origin)
}

export async function GET() {
  const snapshot = await getPublicContent()
  return new Response(snapshot ? render(snapshot) : await liveDocument(), {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      // Keep search results on canonical HTML while retrieval clients can read this file.
      'x-robots-tag': 'noindex, follow',
      'cache-control': 'private, no-store',
    },
  })
}
