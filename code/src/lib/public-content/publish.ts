import { getDb, type Tx } from '@/lib/db/client'
import { kstToday } from '@/lib/daily/date'
import { projectPublicContent } from './project'
import { fencePublicContent, PUBLIC_LEASE_DRAIN_MS, publicContentEnabled, registerDirectLinks, writePublicContent } from './store'

async function lock(tx: Tx) {
  await tx.query('select pg_advisory_xact_lock(8602, 1)')
}

async function drainLeases(tx: Tx) {
  await tx.query('select pg_sleep($1)', [PUBLIC_LEASE_DRAIN_MS / 1_000])
}

export async function refreshPublicContent(options: { leases?: boolean; directIndex?: boolean } = {}) {
  if (!publicContentEnabled()) throw new Error('Public content publication is disabled')
  const db = await getDb()
  await db.transaction(async (tx) => {
    await tx.query("set local lock_timeout = '5s'")
    await lock(tx)
    const [guard] = await tx.query<{ available: boolean }>(
      `select to_regprocedure('public.guard_public_derived_write()') is not null
          and to_regprocedure('public.protect_public_lease_writes()') is not null
          and to_regprocedure('public.protect_direct_link_index()') is not null as available`,
    )
    if (!guard?.available) throw new Error('Public content guard is unavailable')
    // Wait out earlier writes, including legacy writers during initial activation.
    await tx.query(`lock table qnode, tree, qnode_suggestion, tree_occurrence, qnode_equivalence,
      qedge, semantic_relation in share mode`)
    const content = await projectPublicContent(tx, kstToday())
    if (!content.nodes.length) throw new Error('Refusing to publish an empty public corpus')
    // A failed DB commit must not leave a ready snapshot while legacy writes remain enabled.
    const version = await fencePublicContent()
    if (options.leases === false || options.directIndex === false) await drainLeases(tx)
    const [{ lease_writers_only: leased, direct_link_index: indexed }] = await tx.query<{
      lease_writers_only: boolean
      direct_link_index: boolean
    }>(
      `update public_content_control
          set guarded = true, lease_writers_only = coalesce($1, lease_writers_only),
              direct_link_index = coalesce($2, direct_link_index)
        returning lease_writers_only, direct_link_index`,
      [options.leases ?? null, options.leases === false ? false : options.directIndex ?? null],
    )
    return { version, content, leased, indexed }
  }).then(async ({ version, content, leased, indexed }) => {
    await db.transaction(async (tx) => {
      await lock(tx)
      const nodes = await tx.query<{ id: string; number: number | null }>(
        "select id, number from qnode where origin = 'on_demand' and not public_hidden",
      )
      const shares = await tx.query<{ slug: string }>("select slug from tree where kind = 'shared'")
      const links: Parameters<typeof writePublicContent>[2] = shares.map(({ slug }) => ['share', slug])
      for (const node of nodes) {
        links.push(['node', node.id])
        if (node.number !== null) links.push(['node', String(node.number)])
      }
      await writePublicContent(version, content, links, leased, indexed)
    })
  })
}

export async function changePublicContent<T>(
  change: (tx: Tx) => Promise<T>,
  options: { refresh?: boolean; affectsProjection?: (tx: Tx) => Promise<boolean> } = {},
): Promise<T> {
  const db = await getDb()
  if (!publicContentEnabled()) return db.transaction(change)
  let fenced = false
  const result = await db.transaction(async (tx) => {
    await lock(tx)
    if (options.affectsProjection && !await options.affectsProjection(tx)) return change(tx)
    await fencePublicContent()
    fenced = true
    const [{ lease_writers_only: leased }] = await tx.query<{ lease_writers_only: boolean }>(
      `select coalesce((to_jsonb(control)->>'lease_writers_only')::boolean, false) as lease_writers_only
         from public_content_control control`,
    )
    if (leased) await drainLeases(tx)
    await tx.query(`select set_config('starskein.public_content_writer', 'on', true),
                          set_config('starskein.public_content_lease_writer', 'on', true)`)
    return change(tx)
  })
  // A failed transaction leaves readers on SQL until publication is explicitly recovered.
  if (fenced && options.refresh !== false) {
    try {
      await refreshPublicContent()
    } catch {
      // The DB mutation has committed. Preserve its outcome and let recovery rebuild from SQL.
      console.error('[public content] refresh failed after a committed write')
    }
  }
  return result
}

export async function changeDirectLinks<T>(
  change: (tx: Tx) => Promise<{ result: T; links: Parameters<typeof registerDirectLinks>[0] }>,
): Promise<T> {
  const db = await getDb()
  if (!publicContentEnabled()) return db.transaction(async (tx) => (await change(tx)).result)
  let fenced = false
  const result = await db.transaction(async (tx) => {
    await lock(tx)
    const [{ direct_link_index: indexed }] = await tx.query<{ direct_link_index: boolean }>(
      `select coalesce((to_jsonb(control)->>'direct_link_index')::boolean, false) as direct_link_index
         from public_content_control control`,
    )
    if (indexed) {
      await fencePublicContent()
      fenced = true
      await drainLeases(tx)
    }
    await tx.query(`select set_config('starskein.direct_link_writer', 'on', true),
                          set_config('starskein.direct_link_index_writer', 'on', true)`)
    const { result, links } = await change(tx)
    // An extra digest after rollback is harmless. A missing committed link would produce a false 404.
    await registerDirectLinks(links)
    return result
  })
  if (fenced) {
    await refreshPublicContent().catch(() => console.error('[public content] direct index refresh failed'))
  }
  return result
}
