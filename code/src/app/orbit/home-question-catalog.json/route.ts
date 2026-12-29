import { liveHomeCatalog } from '../../../../orbit-search/live-home-catalog.js'
import { publicCatalog } from '@/lib/public-content/read'

export const dynamic = 'force-dynamic'

export async function GET() {
  // Keep bundled lessons and definitions searchable during a source outage.
  // The current CS catalog is served only after a successful source or snapshot read.
  const entries = await publicCatalog(true).then((catalog) => catalog.entries, () => [])
  return Response.json(liveHomeCatalog(entries), {
    headers: { 'cache-control': 'private, no-store' },
  })
}
