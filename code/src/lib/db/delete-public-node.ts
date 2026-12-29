import type { Tx } from '@/lib/db/client'

export async function deletePublicNode(tx: Tx, id: string): Promise<boolean> {
  const [node] = await tx.query<{ keepsWithdrawal: boolean }>(
    `select to_regprocedure('public.retire_deleted_suggestion_target()') is not null as "keepsWithdrawal"
       from qnode where id = $1 for update`,
    [id],
  )
  if (!node) return false
  // Older schemas clear the target on delete. Remove incoming suggestions before
  // the foreign key can make their text look like an unlinked suggestion again.
  if (!node.keepsWithdrawal) {
    await tx.query('delete from qnode_suggestion where target_node_id = $1', [id])
  }
  await tx.query('delete from qnode where id = $1', [id])
  return true
}
