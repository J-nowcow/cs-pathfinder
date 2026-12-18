import { chromium } from 'playwright'
import { mkdir, writeFile, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
const dir = process.argv[3] || '.qa/harbor'
await mkdir(dir, { recursive: true })
const file = pathToFileURL(resolve('dist/Orbit-Harbor.html')).href
const entry = process.argv[2] || file
const errors = [],
  logs = [],
  checks = [],
  requests = []
const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
let p
function record(x) {
  console.log('PASS', x)
  checks.push(x)
}
async function open(dpr = 1, offline = entry === file) {
  const page = await b.newPage({
    viewport: { width: 852, height: 915 },
    deviceScaleFactor: dpr,
    reducedMotion: 'reduce',
    offline,
  })
  page.setDefaultTimeout(6500)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (['warning', 'error'].includes(m.type())) logs.push(m.text().slice(0, 500))
  })
  page.on('request', (r) => {
    if (![entry, file].includes(r.url().split('#')[0]) && !r.url().startsWith('blob:'))
      requests.push(r.url().slice(0, 220))
  })
  return page
}
const $ = (q) => p.locator(q),
  click = (name) => p.getByRole('button', { name, exact: true }).click()
const see = (q, text) => $(q).filter({ hasText: text }).first().waitFor()
const shot = async (name) => {
  await p.mouse.move(2, 2)
  await p.waitForTimeout(175)
  await p.screenshot({ path: dir + '/' + name + '.png' })
}
const change = async (hash) => {
  await p.evaluate((hash) => (location.hash = hash), hash)
  await p.waitForTimeout(240)
}
const action = async (n) => {
  await click('더 보기')
  await click(n)
}
async function save(name) {
  const download = p.waitForEvent('download')
  await action('내보내기')
  const path = dir + '/' + name + '.json'
  await (await download).saveAs(path)
  const result = JSON.parse(execFileSync(process.execPath, ['dist/orbit-replay.mjs', path]))
  assert.equal(result.verified, true)
  return JSON.parse(await readFile(path, 'utf8'))
}
const load = (name) => $('input[type=file]').setInputFiles(dir + '/' + name + '.json')
const stage = () => $('.port-tag').first().waitFor()
const position = () => $('.port-timeline input').evaluate((x) => x.valueAsNumber)
try {
  p = await open(2)
  await p.goto(entry + '#collision')
  await stage()
  assert.equal(await p.title(), 'Orbit Harbor · 결제와 정산')
  assert.equal(await position(), 3)
  await see('.port-head', '12건')
  await shot('Split-2x')
  await click('결제 API')
  await $('.port-note').waitFor()
  await p.waitForTimeout(120)
  assert(
    await $('.port-tag')
      .last()
      .evaluate((x) => {
        const r = x.getBoundingClientRect()
        return x.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
      }),
  )
  await shot('Inspect')
  await p.keyboard.press('Escape')
  await $('.port-note').waitFor({ state: 'hidden' })
  await click('결제 API')
  await click('거래 DB 거절')
  await see('dialog', 'F2-0001')
  await p.keyboard.press('Escape')
  await p.locator('.port-tag').nth(1).click()
  await p.waitForTimeout(160)
  await p.mouse.click(10, 110)
  await $('.port-note').waitFor({ state: 'hidden' })
  await click('실험 도구')
  await p.keyboard.press('Escape')
  assert.equal(await p.evaluate(() => document.activeElement.getAttribute('aria-label')), '실험 도구')
  record('Split DPR 2, 3D, panel, pointer dismissal, Escape and focus')
  await click('대기 자리 1개 추가')
  await see('.port-tag', '대기 1')
  const after = await save('Seat')
  assert.deepEqual(after.view, { id: 'F2-0001', time: 3, side: 'B' })
  await click('다음 사건')
  await see('.port-tag', '처리 1')
  assert.equal(await position(), 4)
  await click('이전 사건')
  await click('변경 전')
  await see('.port-tag', '거절')
  await click('변경 후')
  await see('.port-tag', '대기 1')
  await click('1ms')
  await see('.port-head', '결제 처리 2ms → 1ms')
  await click('3ms')
  await see('.port-head', '결제 처리 1ms → 3ms')
  await load('Seat')
  await see('.port-tag', '대기 1')
  assert.deepEqual(await save('SeatRoundTrip'), after)
  record('Same timestamp comparison, release, 1/2/3 ms, v1 browser and CLI round-trip')
  await click('실험 도구')
  await click('타이밍 검증')
  await see('.port-score', '276가지 성공')
  assert.equal(await $('.samples-grid button').count(), 441)
  assert.equal(await $('.samples-grid .bad').count(), 165)
  await click('다음 사건')
  await see('.port-tag', '기한 초과')
  const proof = await save('Deadline')
  assert.equal(proof.view.time, 40)
  await click('100ms')
  await see('.port-score', '441가지 성공')
  assert.equal(await position(), 40)
  await see('.port-tag', '처리 1')
  await click('처리 2개')
  assert.equal(await position(), 40)
  await see('.port-tag', '완료')
  await click('이전 사건')
  assert.equal(await position(), 30)
  await see('.port-tag', '처리 2')
  for (const choice of ['대기 1개', '대기 1개', '기본', '1ms', '100ms', '처리 2개']) {
    await click(choice)
    assert.equal(await position(), 30)
  }
  await click('기본')
  await see('.port-score', '132가지 성공')
  await $('.samples-grid [aria-pressed=true]').focus()
  for (let i = 0; i < 9; i++) await p.keyboard.press('ArrowRight')
  await see('.verify-why', '결제가')
  assert.equal(await position(), 39)
  await load('Deadline')
  await see('.port-tag', '기한 초과')
  assert.deepEqual(await save('DeadlineRoundTrip'), proof)
  record('Timing grid, same sample with both deadlines, 2.9 ms reversal, keyboard and timing file proof')
  await change('timing/two/20/30/1/40')
  await see('.port-score', '441가지 성공')
  await p.goBack()
  await see('.port-tag', '기한 초과')
  await change('timing/one/55/31/1/10000')
  await see('[role=alert]', '조건')
  await click('닫기')
  await stage()
  await click('전체 24건 보기')
  assert.equal(await $('.port-timeline input').getAttribute('max'), '115')
  await $('.port-timeline input').focus()
  await p.keyboard.press('End')
  assert.equal(await position(), 115)
  await p.keyboard.press('Home')
  assert.equal(await position(), 0)
  await click('첫 두 요청만 보기')
  await click('재생')
  await p.waitForTimeout(450)
  await click('일시 정지')
  assert((await position()) > 0)
  await click('처음부터 재생')
  await p.waitForTimeout(210)
  await click('일시 정지')
  record('Safe invalid hash, history back, full and short seeking and playback')
  await p.close()
  p = await open(1, true)
  await p.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (t, ...args) {
      return t === 'webgl2' ? null : orig.call(this, t, ...args)
    }
  })
  await p.goto(file + '#collision')
  await see('.port-plan', '3D를 사용할 수 없어')
  await click('대기 자리 1개 추가')
  await see('.port-plan', '대기 1')
  await shot('NoGPU')
  await click('다른 타이밍 검증')
  await see('.port-score', '276가지 성공')
  await click('다음 사건')
  await see('.port-plan', '기한 초과')
  await click('설계 편집')
  await $('.diagram').waitFor()
  await click('항구로')
  await see('.port-plan', '기한 초과')
  record('Offline with WebGL disabled, fallback and editor round-trip')
  await p.close()
  p = await open(1, true)
  await p.addInitScript(() => {
    const decode = HTMLImageElement.prototype.decode
    HTMLImageElement.prototype.decode = async function () {
      await new Promise((resolve) => setTimeout(resolve, 1650))
      await decode.call(this)
    }
  })
  await p.goto(file + '#collision')
  await see('.port-plan', '준비 중')
  await click('대기 자리 1개 추가')
  await see('.port-plan', '대기 1')
  await see('.port-tag', '대기 1')
  await p
    .locator('canvas')
    .evaluate((el) => el.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext())
  await see('.port-plan', '3D를 사용할 수 없어')
  record('Delayed GPU initialization retains live edits, context loss switches to diagram')
  assert.deepEqual(errors, [])
  assert.deepEqual(logs, [])
  assert.deepEqual(requests, [])
} catch (e) {
  console.error(e, errors, logs, requests)
  await shot('FAIL')
  process.exitCode = 1
} finally {
  await writeFile(
    dir + '/harbor-checks.json',
    JSON.stringify({ browser: b.version(), entry, checks, logs, errors, requests }, null, 2),
  )
  await b.close()
}
