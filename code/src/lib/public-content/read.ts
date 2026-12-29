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
import { byPublication, publicDailyIndex, publicNodeIndex } from './derived'
import { claimBoundaryRefresh, mayHaveDirectLink, publicContentEnabled, publicBoardViews, publicTreeViews, readPublicContent } from './store'
import type { DailyRead, PublicContent } from './model'

async function readSnapshot() {
  if (process.env.PUBLIC_CONTENT_READ_FROM_SOURCE === '1') return null
  try {
    const snapshot = await readPublicContent()
    const today = kstToday()
    if (snapshot && snapshot.builtFor > today) return null
    if (snapshot?.nextPublication && snapshot.nextPublication <= today) {
      const claimed = await claimBoundaryRefresh(today)
      if (claimed) {
        await refreshPublicContent()
      } else {
        // Only the claimant opens the DB for the normal date transition.
        for (let attempt = 0; attempt < 12; attempt++) {
          await new Promise((resolve) => setTimeout(resolve, 250))
          const current = await readPublicContent({ fresh: true })
          if (current && current.builtFor >= today) return current
        }
        return null
      }
      return readPublicContent({ fresh: true })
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
  const projected = snapshot && publicNodeIndex(snapshot).get(normalized)
  if (projected) return projected
  if (snapshot && !await mayHaveDirectLink('node', key, snapshot).catch(() => true)) return null
  // Membership only selects the live path. The SQL visibility rules still apply.
  await ensureSeeded()
  return loadNode(key, { withRelated, publicRead: true, onDemandOnly: Boolean(snapshot) })
}

export async function publicTree(slug: string, includeViews = true) {
  if (!isValidSlug(slug)) return null
  return treeForSnapshot(slug, await getPublicContent(), includeViews)
}

export async function currentPublicTree(slug: string) {
  return treeForSnapshot(slug, await readSnapshot(), false)
}

async function treeForSnapshot(slug: string, snapshot: PublicContent | null, includeViews: boolean) {
  if (isDailySlug(slug)) {
    if (snapshot) {
      const projected = publicDailyIndex(snapshot).get(slug)
      if (!projected || !includeViews) return projected ?? null
      const extra = await publicTreeViews(projected.id, snapshot).catch(() => 0)
      return { ...projected, views: projected.views + extra }
    }
  }
  if (!isDailySlug(slug) && snapshot && !await mayHaveDirectLink('share', slug, snapshot).catch(() => true)) return null
  await ensureSeeded()
  const tree = await loadTreeBySlug(slug, undefined, undefined, true)
  if (!tree || !includeViews || !publicContentEnabled() || tree.kind !== 'daily') return tree
  const extra = await publicTreeViews(tree.id).catch(() => 0)
  return { ...tree, views: tree.views + extra }
}

export const projectedRoots = byPublication(({ roots }) => roots.map(({ searchText: _, ...root }) => root))

export async function sourceRoots(opts: { limit?: number } = {}) {
  await ensureSeeded()
  return listRoots(opts)
}

export async function publicRoots(opts: { limit?: number } = {}) {
  const snapshot = await getPublicContent()
  if (!snapshot) return sourceRoots(opts)
  if (!opts.limit) return projectedRoots(snapshot)
  return snapshot.recentRoots.slice(0, opts.limit).map(({ searchText: _, ...root }) => root)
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

const catalogWithoutBody = byPublication((snapshot) => {
  const entry = ({ body, ...fields }: typeof snapshot.catalog.entries[number]) => (
    fields
  )
  return {
    entries: snapshot.catalog.entries.map(entry),
    byCategory: snapshot.catalog.byCategory.map(({ category, entries }) => ({
      category, entries: entries.map(entry),
    })),
  }
})

export function projectedCatalog(snapshot: PublicContent, withBody: boolean, date = kstToday()) {
  return { ...(withBody ? snapshot.catalog : catalogWithoutBody(snapshot)), date }
}

export function sourceCatalog(withBody: boolean) {
  return loadCatalog(undefined, withBody ? { canonicalOnly: true, withBody } : { canonicalOnly: true })
}

export async function publicCatalog(withBody = false) {
  const snapshot = await getPublicContent()
  if (!snapshot) return sourceCatalog(withBody)
  return projectedCatalog(snapshot, withBody)
}

export async function publicTodayFeature() {
  const snapshot = await getPublicContent()
  if (!snapshot) return getTodayFeature()
  const tree = snapshot.featuredSlug && publicDailyIndex(snapshot).get(snapshot.featuredSlug)
  const node = tree && publicNodeIndex(snapshot).get(tree.rootNodeId)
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

function compareTrees(a: Pick<DailyRead, 'upvotes' | 'publishedAt' | 'id'>, b: typeof a, popular: boolean) {
  return (popular ? b.upvotes - a.upvotes : 0)
    || Date.parse(b.publishedAt) - Date.parse(a.publishedAt) || b.id.localeCompare(a.id)
}

const orderedTrees = byPublication(({ daily }) => ({
  popular: [...daily].sort((a, b) => compareTrees(a, b, true)),
  recent: [...daily].sort((a, b) => compareTrees(a, b, false)),
}))

export async function publicBoard(opts: Parameters<typeof listTrees>[0]) {
  const snapshot = await getPublicContent()
  if (!snapshot) {
    await ensureSeeded()
    return listTrees({ ...opts, publicationOnly: true })
  }

  const cursor = decodeCursor(opts.cursor)
  const limit = Math.trunc(Math.min(Math.max(opts.limit ?? 12, 1), 50)) || 0
  const popular = opts.sort === 'popular'
  const ordered = orderedTrees(snapshot)[popular ? 'popular' : 'recent']
  const page: DailyRead[] = []
  for (const tree of ordered) {
    if (opts.category && tree.category !== opts.category) continue
    if (cursor && compareTrees(tree, cursor, popular) <= 0) continue
    page.push(tree)
    if (page.length > limit) break
  }
  const hasNext = page.length > limit
  if (hasNext) page.pop()
  const counts = await publicBoardViews(page.map((row) => row.id), snapshot).catch(() => [])
  const trees: BoardTree[] = page.map(({ nodes, rootNodeId: _, ...tree }, i) => ({
    ...tree, nodeCount: nodes.length, views: tree.views + (counts[i] ?? 0),
  }))
  const last = trees.at(-1)
  return { trees, nextCursor: hasNext && last ? encodeCursor(last) : null }
}
