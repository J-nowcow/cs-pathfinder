import { describe, expect, it } from 'vitest'
import { getDb, truncateAll } from '@/lib/db/client'
import { EMBED_DIM } from '@/lib/embed/model'
import { insertNode } from '@/lib/expand/nodes'
import { projectPublicContent } from '@/lib/public-content/project'

describe('public content projection', () => {
  it('keeps aliases and visible neighbours while excluding embargoed, withdrawn and personal rows', async () => {
    await truncateAll()
    const db = await getDb()
    const add = (question: string, origin: 'batch' | 'on_demand' = 'batch') => insertNode({
      normalizedQuestion: question, identityScope: 'generic', body: question + ' body',
      primaryCategory: '네트워크', origin,
    })
    const root = await add('Public root')
    const visible = await add('Public neighbour')
    const embargoed = await add('EMBARGOED_CANARY')
    const hidden = await add('HIDDEN_CANARY')
    const futureChild = await add('FUTURE_CHILD_CANARY')
    const privateNode = await add('PERSONAL_CANARY', 'on_demand')
    const expired = await add('WITHDRAWN_CANARY')
    await db.query("update qnode set public_hidden = true where id = $1", [hidden])
    await db.query("update qnode set status = 'failed' where id = $1", [expired])
    const embedding = Array.from({ length: EMBED_DIM }, (_, i) => i === 0 ? 1 : 0)
    await db.query('update qnode set embedding = $2 where id = any($1::uuid[])',
      [[root, visible, embargoed, hidden, privateNode, expired], embedding])
    await db.query(`insert into tree(slug, title, kind, category, root_node_id, publish_date)
      values ('daily-2026-12-30','EMBARGOED_TREE_CANARY','daily','네트워크',$1,'2026-12-30'),
             ('abcdefghjkmn','SHARED_TREE_CANARY','shared','네트워크',$2,null)`, [embargoed, privateNode])
    await db.query("insert into qnode_suggestion(qnode_id,text,position,target_node_id) values ($1,'Follow-up',0,$2)",
      [root, privateNode])

    await db.query(`insert into tree_occurrence(tree_id, qnode_id, position)
      select id, $1, 0 from tree where root_node_id = $2`, [futureChild, embargoed])
    await db.query(`insert into qnode_suggestion(qnode_id,text,position,target_node_id)
      values ($1,'HIDDEN_SUGGESTION_CANARY',1,$2)`, [root, hidden])

    const first = await projectPublicContent(db, '2026-12-29')
    const node = first.nodes.find((row) => row.id === root)!
    expect(node.number).toBeGreaterThan(0)
    expect(node.related?.map((entry) => entry.id)).toEqual([visible])
    expect(node.suggestions[0].targetNodeId).toBeNull()
    expect(first.nextPublication).toBe('2026-12-30')
    expect(JSON.stringify(first)).not.toMatch(/CANARY|abcdefghjkmn/)

    const second = await projectPublicContent(db, '2026-12-30')
    expect(second.nodes.map((row) => row.id)).toEqual(expect.arrayContaining([embargoed, futureChild]))
    expect(second.daily[0].rootNodeId).toBe(embargoed)
    expect(JSON.stringify(second)).not.toMatch(/HIDDEN_CANARY|PERSONAL_CANARY|SHARED_TREE_CANARY|WITHDRAWN_CANARY/)

    await db.query('update public_content_control set guarded = true')
    try {
      await expect(db.query('update qnode set embedding = null where id = $1', [visible]))
        .rejects.toThrow(/publication workflow/)
      await db.transaction(async (tx) => {
        await tx.query("select set_config('starskein.public_content_writer', 'on', true)")
        await tx.query('update qnode set embedding = null where id = $1', [visible])
        await tx.query('delete from qnode where id = $1', [hidden])
      })
      const updated = await projectPublicContent(db, '2026-12-29')
      const publicRoot = updated.nodes.find((row) => row.id === root)!
      expect(publicRoot.related).toEqual([])
      expect(publicRoot.suggestions.map((row) => row.text)).toEqual(['Follow-up'])
    } finally {
      await db.query('update public_content_control set guarded = false')
    }
  })
})
