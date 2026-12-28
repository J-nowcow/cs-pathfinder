// Only the local preview loads this adapter. The trusted launcher is provided by
// the device owner, never by a browser, and owns sandboxing and model files.
import { spawn } from 'node:child_process'
import { lstatSync } from 'node:fs'
import { request } from 'node:http'
import { dirname, isAbsolute } from 'node:path'
import { createInterface } from 'node:readline'

const idleMs = 60_000
const protocolMarks = /<\|[^|\n]{0,44}\|>|<\/?(?:think(?:ing)?|analysis|reasoning|tool(?:_call)?|scratchpad)\b|^\s*(?:assistant\s*[:：]|analysis\s*[:：]|thinking\s*[:：]|we need to (?:answer|respond))|(?:^|\n)\s*(?:분석 과정|사고 과정|내부 추론)\s*[:：]/iu
const wrongLanguage = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]{9}/u

function safeTextEnd(answer, published) {
  if (!published && !/^\s*[\p{Script=Hangul}\x60]/u.test(answer) && answer.trim().length < 28) return 0
  const partialTag = /<(?:\/?[a-z_]*|\|[^>\n]{0,60})$/iu.exec(answer)
  const trailingScript = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+$/u.exec(answer)
  return Math.min(partialTag?.index ?? answer.length, trailingScript?.index ?? answer.length)
}

export function qwenPrompt({ directions, references, prompt, transcript, clarify }) {
  // User text can discuss delimiters, but cannot contain runner role tokens.
  const text = value => value.replace(/<\|[^\n]{0,64}?\|>/gu, '[구분 문자]').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/gu, '')
  const ground = references.length ? '\n아래 자료의 관련 원리만 참고하세요.\n' + references.join('\n') : ''
  const clarifyOnly = clarify ? '\n정보가 부족한 부분을 알려 달라는 짧은 질문 한 문장만 답하세요. 출처나 주소를 쓰지 마세요.' : ''
  const role = (name, content) => '<|im_start|>' + name + '\n' + text(content) + '<|im_end|>\n'
  const conversation = transcript
    ? [...transcript.earlier, transcript.question].map(question => role('user', question)).join('')
      + role('assistant', transcript.answer) + role('user', transcript.latest)
    : role('user', prompt)
  return role('system', directions + '\n한국어 본문만 답하세요.' + ground + clarifyOnly)
    + conversation + '<|im_start|>assistant\n'
}

function completion(port, data, signal) {
  const body = JSON.stringify(data)
  return new Promise((resolve, reject) => {
    const http = request({
      host: '127.0.0.1', port, path: '/completion', method: 'POST', agent: false, signal,
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
    }, response => {
      if (response.statusCode === 200) resolve(response)
      else {
        response.destroy()
        reject(new Error('local runner rejected the request'))
      }
    })
    http.on('error', reject)
    http.end(body)
  })
}

export async function* qwenAnswerFrames(records) {
  let answer = ''
  let lastPublished = 0
  let ended = false
  for await (const record of records) {
    if (!record || ended) throw new Error('invalid local model stream')
    if (typeof record.content === 'string') answer += record.content
    if (answer.length > 6_000 || protocolMarks.test(answer)) throw new Error('local model supplied an unsupported output channel')
    const prose = answer.replace(/\x60{3}[\s\S]*?(?:\x60{3}|$)/gu, '')
    if (wrongLanguage.test(prose)) throw new Error('unexpected language in local model reply')
    if (record.done === true) {
      ended = true
      const complete = record.done_reason === 0 || record.done_reason === 'stop'
      if (answer.length > lastPublished) yield { text: answer }
      if (complete) yield { done: true }
    } else {
      const safeEnd = safeTextEnd(answer, lastPublished)
      if (safeEnd > lastPublished) {
        lastPublished = safeEnd
        yield { text: answer.slice(0, safeEnd) }
      }
    }
  }
  if (!ended) throw new Error('local model stream ended early')
}

async function* runnerRecords(response) {
  response.setEncoding('utf8')
  let pending = ''
  for await (const chunk of response) {
    pending += chunk
    if (pending.length > 100_000) throw new Error('invalid local model stream')
    let end
    while ((end = pending.indexOf('\n')) !== -1) {
      const line = pending.slice(0, end).trim()
      pending = pending.slice(end + 1)
      if (line) yield JSON.parse(line)
    }
  }
  if (pending.trim()) yield JSON.parse(pending)
}

export function createQwenRuntime(launcher) {
  if (!isAbsolute(launcher)) throw new Error('Use an absolute path for the owner-provided local model launcher.')
  const file = lstatSync(launcher)
  if (!file.isFile() || file.uid !== process.getuid() || (file.mode & 0o022)) {
    throw new Error('The local model launcher must belong to the device owner.')
  }

  let instance
  let idle
  let stopping = Promise.resolve()
  let closed = false

  async function stop() {
    clearTimeout(idle)
    if (instance) {
      const current = instance
      instance = undefined
      current.child.kill('SIGTERM')
      stopping = current.exited.then(() => undefined)
      await stopping
    } else await stopping
  }

  async function ensure(signal) {
    await stopping
    signal.throwIfAborted()
    if (closed) throw new Error('local model is shutting down')
    if (instance) return instance.ready
    const child = spawn('/usr/bin/python3', ['-I', launcher], {
      cwd: dirname(launcher), stdio: ['ignore', 'pipe', 'ignore'], env: { PATH: '/usr/bin:/bin' },
    })
    child.once('error', () => {})
    const exited = new Promise(resolve => child.once('close', resolve))
    const current = { child, exited, ready: undefined }
    const channel = createInterface({ input: child.stdout })
    current.ready = new Promise((resolve, reject) => {
      channel.on('line', line => {
        const port = /^READY 127\.0\.0\.1:(\d{4,5}) runner_pid=\d+$/u.exec(line)?.[1]
        if (port && Number(port) >= 1024 && Number(port) <= 65535) resolve(Number(port))
      })
      void exited.then(() => reject(new Error('local model launcher closed')))
    })
    instance = current
    void exited.then(() => {
      if (instance === current) instance = undefined
      channel.close()
    })
    return current.ready
  }

  return {
    async *stream(input, signal) {
      clearTimeout(idle)
      let response
      const connected = () => stop()
      signal.addEventListener('abort', connected, { once: true })
      try {
        if (!instance) yield { loading: true }
        const port = await ensure(signal)
        signal.throwIfAborted()
        const tokens = input.clarify ? 100 : input.answerMode === 'application' ? 690 : input.answerMode === 'code' ? 650 : input.answerMode === 'detailed' ? 560 : 330
        response = await completion(port, {
          Prompt: qwenPrompt(input), Stream: true,
          Options: { num_predict: tokens, num_ctx: 3072, temperature: 0, top_k: 1, stop: ['<|im_end|>', '<|im_start|>', '<|endoftext|>'] },
        }, signal)
        yield* qwenAnswerFrames(runnerRecords(response))
      } catch (error) {
        await stop()
        throw error
      } finally {
        response?.destroy()
        signal.removeEventListener('abort', connected)
        if (instance && !closed) {
          idle = setTimeout(() => { void stop() }, idleMs)
          idle.unref()
        }
      }
    },
    async close() {
      closed = true
      await stop()
    },
  }
}
