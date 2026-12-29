import { deletePublicNode } from '../src/lib/db/delete-public-node'
import { getPool } from '../src/lib/db/client'
import { changePublicContent, refreshPublicContent } from '../src/lib/public-content/publish'
import { publicContentEnabled } from '../src/lib/public-content/store'

async function main() {
  if (!publicContentEnabled()) throw new Error('Public content store is required')
  const [action, id] = process.argv.slice(2)
  if (!id && (action === 'refresh' || action === 'enable-leases' || action === 'disable-leases')) {
    await refreshPublicContent({ leases: action === 'refresh' ? undefined : action === 'enable-leases' })
    return
  }
  if (!id && (action === 'enable-direct-index' || action === 'disable-direct-index')) {
    await refreshPublicContent({ directIndex: action === 'enable-direct-index' })
    return
  }

  const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
  if (id && uuid.test(id) && (action === 'hide' || action === 'unhide' || action === 'remove')) {
    await changePublicContent(async (tx) => {
      const changed = action === 'remove'
        ? await deletePublicNode(tx, id)
        : (await tx.query('update qnode set public_hidden = $2 where id = $1 returning id', [id, action === 'hide'])).length === 1
      if (!changed) throw new Error('No matching question')
    }, { refresh: false })
    await refreshPublicContent()
    return
  }
  throw new Error('Usage: tsx scripts/public-content.ts refresh | enable-leases | disable-leases | enable-direct-index | disable-direct-index | hide UUID | unhide UUID | remove UUID')
}

try {
  await main()
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
} finally {
  const pool = await getPool().catch(() => null)
  await pool?.end()
}
