import { liveHomeCatalog } from '../../../../orbit-search/live-home-catalog.js'
import { publicCatalog } from '@/lib/public-content/read'

export const dynamic = 'force-dynamic'

export async function GET() {
  const { entries } = await publicCatalog(true)
  return Response.json(liveHomeCatalog(entries), {
    headers: { 'cache-control': 'private, no-store' },
  })
}
