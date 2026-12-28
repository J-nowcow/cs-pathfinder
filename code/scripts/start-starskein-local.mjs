import { execFileSync } from 'node:child_process'
import { mkdtempSync, unlinkSync, rmdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import next from 'next'
import { appleInference, createLocalAnswerHandler, localInference } from './starskein-local-ai.mjs'
import { createQwenRuntime } from './starskein-qwen-runner.mjs'

if (process.platform !== 'darwin' || process.env.VERCEL || process.env.USE_REAL_DB !== '0'
  || process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0') {
  throw new Error('This local preview requires macOS, USE_REAL_DB=0 and TLS verification.')
}

const hostname = '127.0.0.1'
const port = Number(process.argv[2] ?? '4681')
if (!Number.isSafeInteger(port) || port < 1024 || port > 65535) {
  throw new Error('Invalid local preview port.')
}
const origin = `http://${hostname}:${port}`
function configureApple() {
  const temp = mkdtempSync(join(tmpdir(), 'starskein-model-'))
  const helper = join(temp, 'answer')
  process.once('exit', () => {
    try { unlinkSync(helper) } catch {}
    try { rmdirSync(temp) } catch {}
  })
  try {
    execFileSync('/usr/bin/swiftc', [
      '-O', '-parse-as-library', fileURLToPath(new URL('./starskein-apple-model.swift', import.meta.url)), '-o', helper,
    ], { stdio: 'inherit' })
  } catch {
    throw new Error('Unable to compile the Apple Foundation Models helper with the installed macOS SDK.')
  }
  return appleInference(helper)
}

const launcher = process.env.STARSKEIN_QWEN_LAUNCHER
const qwen = launcher ? createQwenRuntime(launcher) : undefined
const engine = qwen ? localInference(qwen.stream, { concise: true }) : configureApple()
const model = qwen ? 'qwen2.5-14b' : 'apple'
const handleAnswer = createLocalAnswerHandler(origin, engine, qwen ? 70_000 : undefined, qwen ? 50_000 : undefined, model)
const app = next({ dev: false, hostname, port })
const handlePage = app.getRequestHandler()
await app.prepare()

const server = createServer(async (req, res) => {
  try {
    if (!(await handleAnswer(req, res))) await handlePage(req, res)
  } catch {
    if (!res.headersSent) res.writeHead(500)
    res.end()
  }
})
server.requestTimeout = 15_000
server.listen(port, hostname, () => console.log(`Starskein local preview at ${origin}`))
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, () => {
    const released = qwen?.close()
    server.close(() => { void Promise.resolve(released).then(() => process.exit(0)) })
  })
}
