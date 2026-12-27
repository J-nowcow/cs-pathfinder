import { FLOW_CHECKPOINT, transactionFrames, type FlowOptions } from './transaction-flow'

export const DB_LESSON_PATH = '/learn/db-connections'
export const DB_RESUME_HASH = '#resume-study'
export const DB_RESUME_HREF = DB_LESSON_PATH + DB_RESUME_HASH
export const CONCURRENCY_PATH = '/learn/engineer/concurrency'

export function comparisonHash(options: FlowOptions, position: number) {
  return `#compare=${options.pool}.${options.rows}.${options.ending}.${position}`
}

export function comparisonFromHash(hash: unknown): { options: FlowOptions; position: number } | null {
  if (typeof hash !== 'string') return null
  const result = /^#compare=([23])\.(same|different)\.(COMMIT|ROLLBACK)\.(\d{1,2})$/.exec(hash)
  if (!result) return null
  const options: FlowOptions = {
    pool: result[1] === '2' ? 2 : 3,
    rows: result[2] === 'same' ? 'same' : 'different',
    ending: result[3] === 'COMMIT' ? 'COMMIT' : 'ROLLBACK',
  }
  const position = Number(result[4])
  return position >= FLOW_CHECKPOINT && position < transactionFrames(options).length ? { options, position } : null
}
