import type { Tx } from '@/lib/db/client'
import { NOT_FOLDED_SQL } from '@/lib/db/equivalence'
import { MIN_RELATION_VOTES } from '@/lib/db/relations'
import { EMBED_DIM, RELATION_MIN_SIMILARITY } from '@/lib/embed/model'
import { RELATED_DISPLAY_LIMIT, type RelatedNode } from '@/lib/expand/nodes'
import { normalizeRelationReason } from '@/lib/relations/reason'

type Projection = RelatedNode & { sourceId: string }

export async function projectRelated(tx: Tx, ids: string[]) {
  const verified = await tx.query<Projection>(
    `with directional as (
       select r.from_id as source, r.to_id as target, r.reason, r.votes from semantic_relation r
        where r.active and r.votes >= $2
       union all
       select r.to_id, r.from_id, r.reason, r.votes from semantic_relation r
        where r.active and r.votes >= $2
     ), picked as (
       select distinct on (r.source, n.id) r.source, n.id, n.number, n.normalized_question,
              n.primary_category, n.created_at, r.reason, r.votes
         from directional r join qnode n on n.id = r.target
        where r.source = any($1::uuid[]) and n.id = any($1::uuid[])
          and n.number is not null and ${NOT_FOLDED_SQL('n')}
        order by r.source, n.id, r.votes desc
     ), ranked as (
       select *, row_number() over (partition by source order by votes desc, created_at, id) as position
         from picked
     )
     select source as "sourceId", id, number, normalized_question as question,
            primary_category as category, reason
       from ranked where position <= $3 order by source, position`,
    [ids, MIN_RELATION_VOTES, RELATED_DISPLAY_LIMIT],
  )

  const byNode = new Map<string, RelatedNode[]>()
  for (const { sourceId, reason, ...target } of verified) {
    const entries = byNode.get(sourceId) ?? []
    entries.push({ ...target, reason: reason?.trim() ? normalizeRelationReason(reason) : null })
    byNode.set(sourceId, entries)
  }
  const vectorCandidates = ids.filter((id) => (byNode.get(id)?.length ?? 0) < RELATED_DISPLAY_LIMIT)
  const [extension] = await tx.query<{ vector: boolean }>("select to_regtype('vector') is not null as vector")
  if (!extension.vector || !vectorCandidates.length) return byNode

  const neighbours = await tx.query<Omit<Projection, 'reason'>>(
    `select me.id as "sourceId", neighbour.*
       from qnode me
       cross join lateral (
         select n.id, n.number, n.normalized_question as question, n.primary_category as category
           from qnode n
          where n.id = any($1::uuid[]) and n.id <> me.id and n.number is not null
            and cardinality(n.embedding) = ${EMBED_DIM} and ${NOT_FOLDED_SQL('n')}
            and 1 - (n.embedding::vector(${EMBED_DIM}) <=> me.embedding::vector(${EMBED_DIM})) >= $3
          order by n.embedding::vector(${EMBED_DIM}) <=> me.embedding::vector(${EMBED_DIM}), n.created_at, n.id
          limit $4
       ) neighbour
      where me.id = any($2::uuid[]) and cardinality(me.embedding) = ${EMBED_DIM}`,
    [ids, vectorCandidates, RELATION_MIN_SIMILARITY, RELATED_DISPLAY_LIMIT],
  )
  for (const { sourceId, ...target } of neighbours) {
    const entries = byNode.get(sourceId) ?? []
    if (entries.length < RELATED_DISPLAY_LIMIT && !entries.some((row) => row.id === target.id)) {
      entries.push({ ...target, reason: null })
      byNode.set(sourceId, entries)
    }
  }
  return byNode
}
