import { ensureSeeded } from '@/lib/db/bootstrap'
import { getDb } from '@/lib/db/client'
import { publicNodeEmbargoSql, publicNodeHiddenSql } from '@/lib/db/public-visibility'
import { kstToday } from '@/lib/daily/date'
import type { Candidate } from '@/lib/streak/suggest'

let pending: Promise<Candidate[] | null> | undefined
let retryAfter = 0

export async function loadMeCandidates(): Promise<Candidate[] | null> {
  if (Date.now() < retryAfter) return null
  // Share the pending query, never a previously successful result.
  pending ??= query()
    .catch(() => {
      retryAfter = Date.now() + 30_000
      console.warn('[me] question list unavailable')
      return null
    })
    .finally(() => { pending = undefined })
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      pending,
      new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), 2_000) }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

async function query() {
  await ensureSeeded()
  const db = await getDb()
  return db.query<Candidate>(
    `select n.id, n.number, n.normalized_question as question, n.primary_category as category
       from qnode n
      where n.status = 'ready'
        and n.origin = 'batch'
        and not ${publicNodeHiddenSql('n')}
        and n.body <> ''
        and n.number is not null
        and not ${publicNodeEmbargoSql('n.id', '$1::date')}
      order by n.number asc`,
    [kstToday()],
  )
}
