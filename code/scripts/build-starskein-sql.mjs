import { copyFileSync, mkdirSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const source = dirname(require.resolve('@sqlite.org/sqlite-wasm/sqlite3.wasm'))
const target = fileURLToPath(new URL('../public/starskein-sql-runtime/', import.meta.url))
mkdirSync(target, { recursive: true })
for (const name of readdirSync(source)) {
  if (/^(?:index\.mjs|sqlite3-bundler-friendly-.*\.mjs|sqlite3-worker1-promiser\.mjs|sqlite3\.wasm|LICENSE\.md)$/.test(name)) {
    copyFileSync(join(source, name), join(target, name))
  }
}
