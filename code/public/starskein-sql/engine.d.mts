import type { Sqlite3Static } from '@sqlite.org/sqlite-wasm'

export const limits: Readonly<{ bytes: number; cases: number; statements: number; rows: number; cellBytes: number; outputBytes: number; runtimeMs: number }>

export type SqlCell = string | number | bigint | null
export type SqlStatement = { statement: string; columns: string[]; rows: SqlCell[][]; changes: number }
export type SqlError = { phase: 'seed' | 'sql' | 'observe'; number: number; message: string; code?: number; detail?: string }
export type SqlCase = { sql: string; stopAfter?: number; observe?: string }
export type SqlRequest = { seed: string; cases: SqlCase[] }
export type SqlReplay = { results: SqlStatement[]; observations: SqlStatement[]; stopped: boolean; rolledBack: boolean; error?: SqlError }
export type SqlResult = { version: string; cases: SqlReplay[] }

export function runPractice(sqlite: Sqlite3Static, request: SqlRequest): SqlResult
