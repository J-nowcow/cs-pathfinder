import { getPool } from '../src/lib/db/client'
import { changePublicContent, refreshPublicContent } from '../src/lib/public-content/publish'
import { publicContentEnabled } from '../src/lib/public-content/store'

async function main() {
  if (!publicContentEnabled()) throw new Error('Public content store is required')
  const [action, id] = process.argv.slice(2)
  if (action === 'refresh' && !id) {
    await refreshPublicContent()
    return
  }

  const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
  if (id && uuid.test(id) && (action === 'hide' || action === 'unhide' || action === 'remove')) {
    const query = action === 'remove'
      ? 'delete from qnode where id = $1 returning id'
      : `update qnode set public_hidden = ${action === 'hide' ? 'true' : 'false'}
          where id = $1 returning id`
    await changePublicContent(async (tx) => {
      const rows = await tx.query(query, [id])
      if (rows.length !== 1) throw new Error('No matching question')
    }, { refresh: false })
    await refreshPublicContent()
    return
  }
  throw new Error('Usage: tsx scripts/public-content.ts refresh | hide UUID | unhide UUID | remove UUID')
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
