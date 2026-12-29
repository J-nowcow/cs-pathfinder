import { publicNodeEmbargoSql } from '@/lib/db/public-visibility'
import { BACKEND_INTERVIEW_30 } from '../../../data/learning-tracks'
import { loadCatalog, type Catalog } from '@/lib/db/catalog'
import type { Tx } from '@/lib/db/client'
import { loadMapData } from '@/lib/db/graph'
import { listRootsByQuestions, listSearchableRoots } from '@/lib/db/roots'
import { type CachedNode } from '@/lib/expand/cache'
import { projectRelated } from './related'
import { PUBLIC_FORMAT, type DailyRead, type PublicContent } from './model'

export const ELIGIBLE = `
  qnode.origin = 'batch' and qnode.status = 'ready'
  and not qnode.public_hidden
  and not ${publicNodeEmbargoSql('qnode.id', '$1::date')}`

export async function projectPublicContent(tx: Tx, today: string): Promise<PublicContent> {
  // Columns are explicit. User rows, drafts, embeds and private sharing metadata never leave SQL.
  const nodes = await tx.query<Omit<CachedNode, 'suggestions' | 'related'> & { createdAt: string }>(
    `select id, number, normalized_question as question, body,
            identity_scope as "identityScope", origin, primary_category as "primaryCategory",
            coalesce(tags, '{}') as tags, level, created_at::text as "createdAt"
       from qnode where ${ELIGIBLE}
       order by created_at, normalized_question, id`,
    [today],
  )
  const publicIds = nodes.map((node) => node.id)
  const ids = new Set(publicIds)
  const suggestions = await tx.query<{
    nodeId: string; id: string; text: string; targetNodeId: string | null
  }>(
    `select qnode_id as "nodeId", id, text,
            case when target_node_id = any($1::uuid[]) then target_node_id end as "targetNodeId"
       from qnode_suggestion s
      where qnode_id = any($1::uuid[])
        and not exists (
          select from qnode target where target.id = s.target_node_id
            and (target.public_hidden or ${publicNodeEmbargoSql('target.id', '$2::date')})
        )
      order by position`,
    [publicIds, today],
  )
  const suggestionsByNode = new Map<string, CachedNode['suggestions']>()
  for (const { nodeId, ...suggestion } of suggestions) {
    const group = suggestionsByNode.get(nodeId) ?? []
    group.push(suggestion)
    suggestionsByNode.set(nodeId, group)
  }
  const related = await projectRelated(tx, publicIds)
  const projected = nodes.map(({ createdAt: _, ...node }) => ({
    ...node,
    suggestions: suggestionsByNode.get(node.id) ?? [],
    related: related.get(node.id) ?? [],
  }))

  const createdAt = new Map(nodes.map((node) => [node.id, node.createdAt]))
  const publicQuestions = new Set(nodes.map((node) => node.question))
  const roots = (await listSearchableRoots(tx, today)).filter((node) => ids.has(node.id))
  const recentRoots = roots.slice().sort((a, b) => {
    // SQL order supplies the tie-breaker for questions created in the same batch.
    return createdAt.get(b.id)!.localeCompare(createdAt.get(a.id)!)
  })
  const rawMap = await loadMapData(today, tx)
  const map = {
    nodes: rawMap.nodes.filter((node) => ids.has(node.id)),
    edges: rawMap.edges.filter((edge) => ids.has(edge.parentId) && ids.has(edge.childId)),
  }
  const rawCatalog = await loadCatalog(today, { canonicalOnly: true, withBody: true }, tx)
  const catalog: Catalog = {
    date: today,
    entries: rawCatalog.entries.filter((node) => ids.has(node.id)),
    byCategory: rawCatalog.byCategory.map((group) => ({
      category: group.category,
      entries: group.entries.filter((node) => ids.has(node.id)),
    })).filter((group) => group.entries.length > 0),
  }
  const trackRoots = (await listRootsByQuestions(BACKEND_INTERVIEW_30.questionKeys, tx, today))
    .filter((node) => ids.has(node.id) && publicQuestions.has(node.question))

  const dailyRows = await tx.query<Omit<DailyRead, 'nodes' | 'publishedAt'> & { publishedAt: Date | string }>(
    `select t.id, t.slug, t.title, t.kind, t.category, t.summary, t.upvotes, t.views,
            t.root_node_id as "rootNodeId", t.published_at as "publishedAt",
            to_char(t.publish_date, 'YYYY-MM-DD') as "publishDate"
       from tree t
      where t.kind = 'daily' and t.author_id is null
        and t.root_node_id = any($1::uuid[]) and t.publish_date <= $2::date
        and not exists (
          select from tree_occurrence o where o.tree_id = t.id and not (o.qnode_id = any($1::uuid[]))
        )
      order by t.publish_date desc`,
    [publicIds, today],
  )
  const occurrences = await tx.query<DailyRead['nodes'][number] & { treeId: string }>(
    `select o.tree_id as "treeId", o.id as "occurrenceId", o.qnode_id as "nodeId",
            o.parent_occurrence_id as "parentOccurrenceId", o.position,
            n.normalized_question as question, n.primary_category as category
       from tree_occurrence o join qnode n on n.id = o.qnode_id
      where o.tree_id = any($1::uuid[]) and n.id = any($2::uuid[])
      order by o.position, o.id`,
    [dailyRows.map((tree) => tree.id), publicIds],
  )
  const treeNodes = new Map<string, DailyRead['nodes']>()
  for (const { treeId, ...node } of occurrences) {
    const group = treeNodes.get(treeId) ?? []
    group.push(node)
    treeNodes.set(treeId, group)
  }
  const daily = dailyRows.map((tree) => ({
    ...tree,
    publishedAt: new Date(tree.publishedAt).toISOString(),
    nodes: treeNodes.get(tree.id) ?? [],
  }))
  const [boundary] = await tx.query<{ date: string | null }>(
    `select to_char(min(t.publish_date), 'YYYY-MM-DD') as date
       from tree t join qnode n on n.id = t.root_node_id
      where t.kind = 'daily' and t.author_id is null and t.publish_date > $1::date
        and n.origin = 'batch' and n.status = 'ready' and not n.public_hidden
        and not exists (
          select from tree_occurrence o join qnode child on child.id = o.qnode_id
           where o.tree_id = t.id and (child.origin <> 'batch' or child.status <> 'ready' or child.public_hidden)
        )`,
    [today],
  )

  return { format: PUBLIC_FORMAT, builtFor: today, nextPublication: boundary.date,
    featuredSlug: daily[0]?.slug ?? null, nodes: projected, roots, recentRoots, total: nodes.length, trackRoots, daily, map, catalog }
}
