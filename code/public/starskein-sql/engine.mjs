export const limits = Object.freeze({
  bytes: 16_384,
  cases: 2,
  statements: 24,
  rows: 100,
  cellBytes: 4096,
  outputBytes: 65_536,
  runtimeMs: 4_000,
})

const actions = [
  'SELECT', 'READ', 'RECURSIVE', 'INSERT', 'UPDATE', 'DELETE',
  'CREATE_TABLE', 'DROP_TABLE', 'CREATE_INDEX', 'DROP_INDEX', 'REINDEX', 'TRANSACTION', 'SAVEPOINT',
]
const functions = new Set([
  'abs', 'avg', 'changes', 'char', 'coalesce', 'count', 'date', 'datetime', 'glob',
  'group_concat', 'hex', 'ifnull', 'iif', 'instr', 'julianday', 'length', 'like',
  'lower', 'ltrim', 'max', 'min', 'nullif', 'replace', 'round', 'rtrim', 'sqlite_version',
  'strftime', 'substr', 'substring', 'sum', 'time', 'total', 'trim', 'typeof', 'unicode', 'upper',
])
const encoder = new TextEncoder()
const decoder = new TextDecoder()

function validate({ seed, cases }) {
  if (!Array.isArray(cases) || !cases.length || cases.length > limits.cases) throw new Error('case-limit')
  for (const input of [seed, ...cases.flatMap(({ sql, observe }) => [sql, observe ?? ''])]) {
    if (typeof input !== 'string' || input.includes('\0') || encoder.encode(input).length > limits.bytes) {
      throw new Error('input-limit')
    }
  }
  for (const { sql, stopAfter } of cases) {
    if (!sql.trim()) throw new Error('empty-sql')
    if (stopAfter !== undefined && (!Number.isInteger(stopAfter) || stopAfter < 1 || stopAfter > limits.statements)) {
      throw new Error('stop-limit')
    }
  }
}

function readCell(capi, wasm, stmt, column) {
  const type = capi.sqlite3_column_type(stmt, column)
  if (type === capi.SQLITE_NULL) return null
  if (type === capi.SQLITE_INTEGER) return capi.sqlite3_column_int64(stmt, column)
  if (type === capi.SQLITE_FLOAT) return capi.sqlite3_column_double(stmt, column)
  const pointer = capi.sqlite3_column_blob(stmt, column)
  const bytes = capi.sqlite3_column_bytes(stmt, column)
  if (bytes > limits.cellBytes) throw new Error('cell-limit')
  const data = wasm.heap8u().subarray(pointer, pointer + bytes)
  if (type === capi.SQLITE_TEXT) return decoder.decode(data)
  return "X'" + Array.from(data, byte => byte.toString(16).padStart(2, '0')).join('') + "'"
}

export function runPractice(sqlite, request) {
  validate(request)
  const { capi, wasm } = sqlite
  const allowed = new Set(actions.map(name => capi['SQLITE_' + name]))
  const queries = new Set(['SELECT', 'READ', 'RECURSIVE'].map(name => capi['SQLITE_' + name]))
  const budget = { rows: 0, bytes: 0 }
  const deadline = performance.now() + 3_000
  function charge(value) {
    budget.bytes += typeof value === 'string' ? encoder.encode(value).length + 8 : 32
    if (budget.bytes > limits.outputBytes) throw new Error('output-limit')
  }

  const cases = request.cases.map(({ sql, stopAfter, observe }) => {
    const db = new sqlite.oo1.DB(':memory:', 'c')
    let phase = 'seed'
    let number = 1
    let rolledBack = false
    let stopped = false
    const results = []
    const observations = []
    let authorizationDenied = false
    function check(code, expected = capi.SQLITE_OK) {
      if (code === expected) return
      const reason = code === capi.SQLITE_INTERRUPT ? 'time-limit' : authorizationDenied ? 'not-allowed' : 'sqlite'
      throw Object.assign(new Error(reason), { code, detail: capi.sqlite3_errmsg(db.pointer).slice(0, 400) })
    }

    function execute(script, output, stop) {
      const scope = wasm.scopedAllocPush()
      try {
        let tail = wasm.scopedAllocCString(script, false)
        const stmtOut = wasm.scopedAllocPtr()
        const tailOut = wasm.scopedAllocPtr()
        let count = 0
        while (wasm.peek8(tail)) {
          number = count + 1
          authorizationDenied = false
          const start = tail
          check(capi.sqlite3_prepare_v3(db.pointer, start, -1, capi.SQLITE_PREPARE_NO_VTAB, stmtOut, tailOut))
          const stmt = wasm.peekPtr(stmtOut)
          tail = wasm.peekPtr(tailOut)
          if (!stmt) continue
          try {
            count++
            if (count > limits.statements) throw new Error('statement-limit')
            if (phase === 'observe' && !capi.sqlite3_stmt_readonly(stmt)) throw new Error('not-allowed')
            const before = db.changes(true)
            const columns = Array.from({ length: capi.sqlite3_column_count(stmt) }, (_, i) => capi.sqlite3_column_name(stmt, i))
            const rows = []
            let status
            while ((status = capi.sqlite3_step(stmt)) === capi.SQLITE_ROW) {
              if (++budget.rows > limits.rows) throw new Error('row-limit')
              if (!output) continue
              const row = columns.map((_, i) => readCell(capi, wasm, stmt, i))
              row.forEach(charge)
              rows.push(row)
            }
            check(status, capi.SQLITE_DONE)
            if (output) {
              const statement = decoder.decode(wasm.heap8u().subarray(start, tail)).trim()
              charge(statement)
              columns.forEach(charge)
              output.push({ statement, columns, rows, changes: db.changes(true) - before })
            }
          } finally {
            capi.sqlite3_finalize(stmt)
          }
          if (count === stop) return true
        }
        return false
      } finally {
        wasm.scopedAllocPop(scope)
      }
    }

    try {
      check(capi.sqlite3_db_config(db.pointer, capi.SQLITE_DBCONFIG_DEFENSIVE, 1, 0))
      check(capi.sqlite3_db_config(db.pointer, capi.SQLITE_DBCONFIG_ENABLE_LOAD_EXTENSION, 0, 0))
      db.exec('PRAGMA temp_store=MEMORY; PRAGMA max_page_count=512; PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF;')
      for (const [name, limit] of Object.entries({
        LENGTH: 65_536, SQL_LENGTH: limits.bytes, COLUMN: 32, EXPR_DEPTH: 40, COMPOUND_SELECT: 16,
        VDBE_OP: 25_000, FUNCTION_ARG: 32, ATTACHED: 0, LIKE_PATTERN_LENGTH: 512, WORKER_THREADS: 0,
      })) capi.sqlite3_limit(db.pointer, capi['SQLITE_LIMIT_' + name], limit)
      capi.sqlite3_progress_handler(db.pointer, 1_000, () => Number(performance.now() >= deadline), 0)
      check(capi.sqlite3_set_authorizer(db.pointer, (_context, action, _name, member, database) => {
        if (action === capi.SQLITE_FUNCTION ? functions.has(member)
          : (phase === 'observe' ? queries : allowed).has(action) && (!database || database === 'main')) {
          return capi.SQLITE_OK
        }
        authorizationDenied = true
        return capi.SQLITE_DENY
      }, 0))
      execute(request.seed)
      if (!capi.sqlite3_get_autocommit(db.pointer)) throw new Error('seed-transaction')
      phase = 'sql'
      stopped = execute(sql, results, stopAfter)
      if (!capi.sqlite3_get_autocommit(db.pointer)) {
        db.exec('ROLLBACK')
        rolledBack = true
      }
      phase = 'observe'
      if (observe?.trim()) execute(observe, observations)
      return { results, observations, stopped, rolledBack }
    } catch (error) {
      return { results, observations, stopped, rolledBack, error: { phase, number, message: error.message, code: error.code, detail: error.detail } }
    } finally {
      db.close()
    }
  })
  return { version: sqlite.version.libVersion, cases }
}
