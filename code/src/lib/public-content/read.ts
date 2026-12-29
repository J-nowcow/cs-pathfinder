import { cache } from 'react'
import { ensureSeeded } from '@/lib/db/bootstrap'
import { loadCatalog } from '@/lib/db/catalog'
import { loadMapData } from '@/lib/db/graph'
import { countRoots, listRoots, listRootsByQuestions, listSearchableRoots } from '@/lib/db/roots'
import { listTrees, loadTreeBySlug, type BoardTree } from '@/lib/db/trees'
import { kstToday } from '@/lib/daily/date'
import { getTodayFeature } from '@/lib/daily/today'
import { isNodeKey, loadNode } from '@/lib/expand/cache'
import { isDailySlug, isValidSlug } from '@/lib/tree/slug'
import { decodeCursor, encodeCursor } from '@/lib/tree/cursor'
import { refreshPublicContent } from './publish'
import { claimBoundaryRefresh, mayHaveDirectLink, publicContentEnabled, publicBoardViews, publicTreeViews, readPublicContent } from './store'
import type { DailyRead } from './model'

async function readSnapshot() {
  if (process.env.PUBLIC_CONTENT_READ_FROM_SOURCE === '1') return null
  try {
    const snapshot = await readPublicContent()
    const today = kstToday()
    if (snapshot?.nextPublication && snapshot.nextPublication <= today) {
      const claimed = await claimBoundaryRefresh(today)
      if (claimed) {
        await refreshPublicContent()
      } else {
        // Only the claimant opens the DB for the normal date transition.
        for (let attempt = 0; attempt < 12; attempt++) {
          await new Promise((resolve) => setTimeout(resolve, 250))
          const current = await readPublicContent()
          if (current && current.builtFor >= today) return current
        }
        return null
      }
      return readPublicContent()
    }
    return snapshot
  } catch {
    console.error('[public content] read failed; serving from the source')
    return null
  }
}

export const getPublicContent = cache(readSnapshot)

export async function publicNode(key: string, withRelated = false) {
  if (!isNodeKey(key)) return null
  const snapshot = await getPublicContent()
  const normalized = key.toLowerCase()
  const projected = snapshot?.nodes.find((node) => node.id === normalized || String(node.number) === key)
  if (projected) return projected
  if (snapshot && !await mayHaveDirectLink('node', key).catch(() => true)) return null
  // Membership only selects the live path. The SQL visibility rules still apply.
  await ensureSeeded()
  return loadNode(key, { withRelated, publicRead: true, onDemandOnly: Boolean(snapshot) })
}

export async function publicTree(slug: string) {
  if (!isValidSlug(slug)) return null
  const snapshot = await getPublicContent()
  if (isDailySlug(slug)) {
    if (snapshot) {
      const projected = snapshot.daily.find((tree) => tree.slug === slug)
      if (!projected) return null
      const extra = await publicTreeViews(projected.id).catch(() => 0)
      return { ...projected, views: projected.views + extra }
    }
  }
  if (!isDailySlug(slug) && snapshot && !await mayHaveDirectLink('share', slug).catch(() => true)) return null
  await ensureSeeded()
  const tree = await loadTreeBySlug(slug, undefined, undefined, true)
  if (!tree || !publicContentEnabled() || tree.kind !== 'daily') return tree
  const extra = await publicTreeViews(tree.id).catch(() => 0)
  return { ...tree, views: tree.views + extra }
}

export async function publicRoots(opts: { limit?: number } = {}) {
  const snapshot = await getPublicContent()
  if (!snapshot) {
    await ensureSeeded()
    return listRoots(opts)
  }
  const roots = opts.limit ? snapshot.recentRoots.slice(0, opts.limit) : snapshot.roots
  return roots.map(({ searchText: _, ...root }) => root)
}

export async function publicSearchableRoots() {
  const snapshot = await getPublicContent()
  if (snapshot) return snapshot.roots
  await ensureSeeded()
  return listSearchableRoots()
}

export async function publicRootCount() {
  const snapshot = await getPublicContent()
  if (snapshot) return snapshot.total
  return countRoots()
}

export async function publicTrackRoots(questions: readonly string[]) {
  const snapshot = await getPublicContent()
  if (!snapshot) return listRootsByQuestions(questions)
  const keys = new Set(questions)
  return snapshot.trackRoots.filter((root) => keys.has(root.question))
}

export async function publicMap() {
  const snapshot = await getPublicContent()
  if (snapshot) return snapshot.map
  await ensureSeeded()
  return loadMapData()
}

export async function publicCatalog(withBody = false) {
  const snapshot = await getPublicContent()
  const today = kstToday()
  if (!snapshot) return loadCatalog(undefined, withBody ? { canonicalOnly: true, withBody } : { canonicalOnly: true })
  const entry = ({ body, ...fields }: typeof snapshot.catalog.entries[number]) => (
    withBody ? { ...fields, body } : fields
  )
  return {
    date: today,
    entries: snapshot.catalog.entries.map(entry),
    byCategory: snapshot.catalog.byCategory.map(({ category, entries }) => ({
      category, entries: entries.map(entry),
    })),
  }
}

export async function publicTodayFeature() {
  const snapshot = await getPublicContent()
  if (!snapshot) return getTodayFeature()
  const tree = snapshot.daily.find((row) => row.slug === snapshot.featuredSlug)
  const node = tree && snapshot.nodes.find((item) => item.id === tree.rootNodeId)
  if (!node) return null
  return {
    nodeId: node.id,
    question: node.question,
    category: tree.category,
    excerpt: node.body.split('\n\n')[0] ?? '',
    isToday: tree.publishDate === kstToday(),
    treeSlug: tree.slug,
  }
}

export async function publicBoard(opts: Parameters<typeof listTrees>[0]) {
  const snapshot = await getPublicContent()
  if (!snapshot) {
    await ensureSeeded()
    return listTrees({ ...opts, publicationOnly: publicContentEnabled() })
  }

  const cursor = decodeCursor(opts.cursor)
  const limit = Math.min(Math.max(opts.limit ?? 12, 1), 50)
  function compare(a: Pick<DailyRead, 'upvotes' | 'publishedAt' | 'id'>, b: typeof a) {
    const byVotes = opts.sort === 'popular' ? b.upvotes - a.upvotes : 0
    return byVotes || Date.parse(b.publishedAt) - Date.parse(a.publishedAt) || b.id.localeCompare(a.id)
  }
  const ordered = snapshot.daily
    .filter((tree) => (!opts.category || tree.category === opts.category) && (!cursor || compare(tree, cursor) > 0))
    .sort(compare)
  const page = ordered.slice(0, limit)
  const counts = await publicBoardViews(page.map((row) => row.id)).catch(() => [])
  const trees: BoardTree[] = page.map(({ nodes, rootNodeId: _, ...tree }, i) => ({
    ...tree, nodeCount: nodes.length, views: tree.views + (counts[i] ?? 0),
  }))
  const last = trees.at(-1)
  return { trees, nextCursor: ordered.length > limit && last ? encodeCursor(last) : null }
}
