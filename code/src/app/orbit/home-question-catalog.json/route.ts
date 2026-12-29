import { liveHomeCatalog } from '../../../../orbit-search/live-home-catalog.js'
import { byPublication } from '@/lib/public-content/derived'
import { getPublicContent, sourceCatalog } from '@/lib/public-content/read'

export const dynamic = 'force-dynamic'

const render = byPublication((snapshot) => JSON.stringify(liveHomeCatalog(snapshot.catalog.entries)))

export async function GET() {
  const snapshot = await getPublicContent()
  const body = snapshot ? render(snapshot) : JSON.stringify(liveHomeCatalog((await sourceCatalog(true)).entries))
  return new Response(body, {
    headers: { 'content-type': 'application/json', 'cache-control': 'private, no-store' },
  })
}
