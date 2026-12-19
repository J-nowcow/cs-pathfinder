import { maxSql, maxRows, pageSize, pages, runMilliseconds, seedSQL } from './model.js';

const allowedFunctions = new Set(('abs avg cast char coalesce concat count dense_rank first_value format glob group_concat '
  + 'hex ifnull iif instr lag last_value lead length like likelihood likely lower ltrim max min nth_value ntile nullif '
  + 'printf rank replace round row_number rtrim sign substr substring sum total trim typeof unicode unlikely upper').split(' '));
let database;
let selected;
let sqlite;
let wasmData = Uint8Array.from(atob(__ORBIT_SQL_WASM__), character => character.charCodeAt(0));

// Use the shipped WASM bytes and disable persistent VFS registration in the vendor API.
globalThis.sqlite3ApiConfig = { disable: { vfs: { opfs: true, 'opfs-vfs': true, 'opfs-sahpool': true, 'opfs-wl': true } } };
const engine = sqlite3InitModule({ instantiateWasm(imports, ready) {
  const module = new WebAssembly.Module(wasmData);
  const instance = new WebAssembly.Instance(module, imports);
  ready(instance, module);
  return instance.exports;
} }).then(instance => {
  sqlite = instance;
  wasmData = null;
  return instance;
});

function seed(condition) {
  if (selected === condition && database) return database;
  database?.close();
  database = undefined;
  selected = undefined;
  const db = new sqlite.oo1.DB(':memory:', 'c');
  const { capi: c } = sqlite;
  try {
    db.exec('PRAGMA temp_store=MEMORY; PRAGMA trusted_schema=OFF; PRAGMA hard_heap_limit=33554432;');
    db.exec(seedSQL(__ORBIT_SQL_CONDITIONS__.conditions[condition].raw));
    db.exec('PRAGMA query_only=ON;');
    c.sqlite3_limit(db, c.SQLITE_LIMIT_LENGTH, 65536);
    c.sqlite3_limit(db, c.SQLITE_LIMIT_COLUMN, 16);
    c.sqlite3_limit(db, c.SQLITE_LIMIT_SQL_LENGTH, maxSql * 4 + 32);
    c.sqlite3_limit(db, c.SQLITE_LIMIT_ATTACHED, 0);
    const rc = c.sqlite3_set_authorizer(db, (_arg, type, name, field, schema) => {
      if (type === c.SQLITE_SELECT || type === c.SQLITE_RECURSIVE) return c.SQLITE_OK;
      if (type === c.SQLITE_READ && (name === 'orders' || name === 'order_items')
        && (schema === 'main' || !schema)) return c.SQLITE_OK;
      if (type === c.SQLITE_FUNCTION && allowedFunctions.has(field)) return c.SQLITE_OK;
      return c.SQLITE_DENY;
    }, 0);
    db.checkRc(rc);
    database = db;
    selected = condition;
    return database;
  } catch (error) {
    db.close();
    throw error;
  }
}

function singleStatement(db, sql, use) {
  const { capi: c, wasm } = sqlite;
  const scope = wasm.scopedAllocPush();
  let statement;
  try {
    const start = wasm.scopedAllocCString(sql);
    const out = wasm.scopedAlloc(wasm.ptr.size);
    const tail = wasm.scopedAlloc(wasm.ptr.size);
    let next = start;
    while (wasm.peek(next, 'i8') !== 0) {
      wasm.pokePtr([out, tail], 0);
      db.checkRc(c.sqlite3_prepare_v3(db, next, -1, c.SQLITE_PREPARE_NO_VTAB, out, tail));
      const candidate = wasm.peekPtr(out);
      if (candidate && statement) {
        c.sqlite3_finalize(candidate);
        throw new Error('조회문은 한 번에 하나만 실행할 수 있어요.');
      }
      if (candidate) statement = candidate;
      next = wasm.peekPtr(tail);
    }
    if (!statement || !c.sqlite3_stmt_readonly(statement) || !c.sqlite3_column_count(statement)) {
      throw new Error('SELECT 조회문을 한 개 입력하세요.');
    }
    return use(statement);
  } finally {
    if (statement) c.sqlite3_finalize(statement);
    wasm.scopedAllocPop(scope);
  }
}

function read(db, sql, page, explain = false) {
  const { capi: c } = sqlite;
  return singleStatement(db, sql, stmt => {
    if (c.sqlite3_stmt_isexplain(stmt)) throw new Error('실행계획은 결과에서 열 수 있어요.');
    if (explain) db.checkRc(c.sqlite3_stmt_explain(stmt, 2));
    const values = { ':page_size': pageSize, ':offset': pageSize * page, ':page': page + 1 };
    for (let i = 1; i <= c.sqlite3_bind_parameter_count(stmt); i++) {
      const name = c.sqlite3_bind_parameter_name(stmt, i);
      if (!Object.hasOwn(values, name)) throw new Error('쪽 인수는 :page_size, :offset, :page를 쓸 수 있어요.');
      db.checkRc(c.sqlite3_bind_int(stmt, i, values[name]));
    }
    const columns = Array.from({ length: c.sqlite3_column_count(stmt) }, (_, i) => c.sqlite3_column_name(stmt, i));
    const rows = [];
    const integer = [];
    let rc;
    while ((rc = c.sqlite3_step(stmt)) === c.SQLITE_ROW) {
      if (rows.length === maxRows) throw new Error('한 쪽에서 300행을 넘었어요. 조회 범위를 줄여 다시 실행하세요.');
      integer.push(columns.length === 2 && columns.every((_, i) => c.sqlite3_column_type(stmt, i) === c.SQLITE_INTEGER));
      rows.push(columns.map((_, i) => {
        const value = c.sqlite3_column_js(stmt, i);
        if (value instanceof Uint8Array) return '[BLOB ' + value.byteLength + '바이트]';
        if (typeof value === 'bigint') return String(value);
        return typeof value === 'string' && value.length > 240 ? value.slice(0, 240) + '…' : value;
      }));
    }
    if (rc === c.SQLITE_INTERRUPT) throw new Error('실행 시간 3초를 넘겼어요. 쿼리를 고쳐 다시 실행할 수 있어요.');
    if (rc === c.SQLITE_AUTH) throw new Error('합성 원장의 읽기 전용 조회만 실행할 수 있어요.');
    if (rc !== c.SQLITE_DONE) db.checkRc(rc);
    return { columns, rows, integer };
  });
}

self.onmessage = async event => {
  const { id, sql, condition } = event.data;
  try {
    await engine;
    if (!__ORBIT_SQL_CONDITIONS__.conditions[condition] || typeof sql !== 'string'
      || !sql.trim() || sql.length > maxSql || sql.includes('\0')) throw new Error('입력 SQL 또는 자료 번호를 확인하세요.');
    const db = seed(condition);
    const { capi: c, version } = sqlite;
    const started = performance.now();
    c.sqlite3_progress_handler(db, 1000, () => Number(performance.now() - started > runMilliseconds), 0);
    try {
      const results = pages.map(page => {
        const start = performance.now();
        const result = read(db, sql, page);
        const ms = performance.now() - start;
        const plan = read(db, sql, page, true).rows;
        return { ...result, plan, ms };
      });
      self.postMessage({ id, results, version: version.libVersion });
    } finally {
      c.sqlite3_progress_handler(db, 0, 0, 0);
    }
  } catch (error) {
    const message = String(error.message);
    self.postMessage({ id, error: /not authorized|authorization denied/.test(message)
      ? '합성 원장의 읽기 전용 조회만 실행할 수 있어요.' : message.slice(0, 320) });
  }
};

engine.then(() => self.postMessage({ ready: true }), error => {
  self.postMessage({ fatal: String(error.message).slice(0, 320) });
});
