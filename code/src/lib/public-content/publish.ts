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
  const db = await getDb()
  await db.transaction(async (tx) => {
    await lock(tx)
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
  options: { refresh?: boolean } = {},
): Promise<T> {
  const db = await getDb()
  if (!publicContentEnabled()) return db.transaction(change)
  let fenced = false
  const result = await db.transaction(async (tx) => {
    await lock(tx)
    await fencePublicContent()
    fenced = true
    const [{ lease_writers_only: leased }] = await tx.query<{ lease_writers_only: boolean }>(
      'select lease_writers_only from public_content_control',
    )
    if (leased) await drainLeases(tx)
    await tx.query(`select set_config('starskein.public_content_writer', 'on', true),
                          set_config('starskein.public_content_lease_writer', 'on', true)`)
    return change(tx)
  }).catch(async (error: unknown) => {
    if (fenced) {
      await refreshPublicContent().catch(() => console.error('[public content] rollback refresh failed'))
    }
    throw error
  })
  if (options.refresh !== false) {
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
      'select direct_link_index from public_content_control',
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
  }).finally(async () => {
    if (fenced) await refreshPublicContent().catch(() => console.error('[public content] direct index refresh failed'))
  })
  return result
}
