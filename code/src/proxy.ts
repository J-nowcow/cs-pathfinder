import { NextResponse, type NextRequest } from 'next/server'
import { currentPublicTree } from '@/lib/public-content/read'
import { confirmPublicTreeView, confirmedPublicViews, PUBLIC_VIEW_RECEIPT } from '@/lib/public-content/store'
import { isDailySlug } from '@/lib/tree/slug'

export async function proxy(request: NextRequest) {
  if (!confirmedPublicViews() || (request.method !== 'GET' && request.method !== 'HEAD')) {
    return NextResponse.next()
  }
  const path = request.nextUrl.pathname.split('/')[2] ?? ''
  let slug: string
  try {
    slug = decodeURIComponent(path)
  } catch {
    return NextResponse.next()
  }
  if (!isDailySlug(slug)) return NextResponse.next()

  try {
    const headers = new Headers(request.headers)
    const tree = await currentPublicTree(slug)
    // Overwrite any incoming receipt. The page validates visibility independently.
    headers.set(PUBLIC_VIEW_RECEIPT, 'missing')
    if (tree?.kind === 'daily') {
      const total = await confirmPublicTreeView(tree.id)
      headers.set(PUBLIC_VIEW_RECEIPT, tree.id + ':' + total)
    }
    return NextResponse.next({ request: { headers } })
  } catch {
    // Flight may send a success status by the time an error reaches a page.
    return new NextResponse(null, { status: 503, headers: { 'cache-control': 'private, no-store' } })
  }
}

export const config = {
  matcher: [
    {
      source: '/t/:slug',
      missing: [{ type: 'header', key: 'rsc', value: '1' }],
    },
    {
      source: '/t/:slug',
      // Next strips Flight headers before calling Proxy. Its matcher sees
      // them first and can leave shell-only prefetches on the original path.
      missing: [
        { type: 'header', key: 'next-router-prefetch', value: '(1|2)' },
        { type: 'header', key: 'next-router-segment-prefetch', value: '/_tree' },
      ],
    },
  ],
}
