import { chromium } from 'playwright'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const file = pathToFileURL(resolve('dist/Orbit-Harbor.html')).href
const entry = process.argv[2] || file
const dir = resolve(process.argv[3] || '.qa/lab')
await mkdir(dir, { recursive: true })
const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const checks = [],
  errors = [],
  unexpected = []
const report = { browser: b.version(), checks, errors, unexpected }
const log = (msg) => {
  checks.push(msg)
  console.log('PASS', msg)
}
function watch(p) {
  p.setDefaultTimeout(10000)
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text().slice(0, 500))
  })
  p.on('request', (r) => {
    if (![file, entry].includes(r.url().split('#')[0]) && !r.url().startsWith('blob:'))
      unexpected.push(r.url().slice(0, 100))
  })
}
let p = await b.newPage({ viewport: { width: 1440, height: 900 } })
watch(p)
const el = (sel) => p.locator(sel)
const click = (name) => p.getByRole('button', { name, exact: true }).click()
const contains = (sel, text) => el(sel).filter({ hasText: text }).first().waitFor()
const snap = async (n) => {
  await p.mouse.move(3, 4)
  await p.waitForTimeout(230)
  await p.screenshot({ path: join(dir, n + '.png') })
}
const time = async () => Number(await el('.wave input').inputValue())
const saved = () => p.evaluate(() => localStorage.getItem('orbit.lab.editor.v1'))
const setFile = (path) => el('input[type=file]').setInputFiles(path)
const view = async (side) => {
  await el('.switch button')
    .nth(side === 'A' ? 0 : 1)
    .click()
  await contains('.live>b', side + ' 현재')
}
async function download(name) {
  const pending = p.waitForEvent('download')
  await click('내보내기')
  const path = join(dir, name + '.json')
  await (await pending).saveAs(path)
  execFileSync(process.execPath, ['dist/orbit-replay.mjs', path])
  return JSON.parse(await readFile(path, 'utf8'))
}
async function sizes(count) {
  const rects = await p.evaluate(() => {
    const all = (selector) =>
      Array.from(document.querySelectorAll(selector))
        .filter((n) => getComputedStyle(n).visibility !== 'hidden')
        .map((n) => ({
          label: n.innerText,
          box: n.getBoundingClientRect().toJSON(),
          clipped: n.scrollWidth > n.clientWidth + 1,
        }))
    return {
      pins: all('.pin'),
      buttons: all(
        '.lab-tools button, .lab-tools .hint, .switch button, header button, .controls button, .live strong, .player select',
      ),
      labels: all('.pin span'),
      width: innerWidth,
      height: innerHeight,
      overflow: document.body.scrollWidth > innerWidth || document.body.scrollHeight > innerHeight,
    }
  })
  assert.equal(rects.pins.length, count, JSON.stringify(rects.pins))
  assert.ok(!rects.overflow)
  for (const label of rects.labels) assert.ok(!label.clipped, label.label + ' clipped')
  const boxes = [...rects.pins, ...rects.buttons]
  boxes.forEach(({ box: a, label }, i) => {
    assert.ok(
      a.left >= 0 && a.top >= 0 && a.right <= rects.width + 1 && a.bottom <= rects.height + 1,
      label + ' out of view',
    )
    for (const { box: c, label: name } of boxes.slice(i + 1))
      assert.ok(
        a.right <= c.left + 0.5 ||
          c.right <= a.left + 0.5 ||
          a.bottom <= c.top + 0.5 ||
          c.bottom <= a.top + 0.5,
        label + ' overlaps ' + name,
      )
  })
}
try {
  await p.goto(entry+'#editor')
  await el('.pin').first().waitFor()
  await snap('Editor')
  await click('부하 실험')
  await contains('.switcher', '온라인 서점')
  await snap('Bookshop')
  await el('.presets select').selectOption('Concert')
  await contains('.difference', '6,590')
  assert.equal(await time(), 3330)
  assert.match(await el('.why').innerText(), /F1-0017/)
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [1920, 1080],
  ]) {
    await p.setViewportSize({ width, height })
    await snap('Shared-' + width)
    await sizes(6)
    await view('B')
    await snap('Split-' + width)
    await sizes(7)
    assert.equal(await time(), 3330)
    await view('A')
  }
  log('Three desktop sizes, all 3D labels, controls, comparison and time preserved')
  await p.setViewportSize({ width: 1440, height: 900 })
  await el('[data-pin=sms]').click()
  await contains('.pool-readout', '대기 13')
  await view('B')
  await el('[data-pin=otp]').click()
  await view('A')
  await el('.town').waitFor()
  await el('.test-one').click()
  await contains('.difference', '825')
  await snap('Exclusion')
  const omit = await download('omit')
  assert.equal(omit.input.B.omit, 'F1-0017')
  assert.equal(omit.arrivals.length, 22)
  assert.deepEqual({ ...omit.input.B, omit: null }, omit.input.A)
  await click('이전 실험으로')
  await contains('.difference', '6,590')
  assert.equal(await time(), 3330)
  await el('.town').waitFor()
  await click('도착 당시 앞선 16건 보기')
  await contains('.queue-table', 'F1-0018')
  assert.equal(await el('.queue-table').count(), 17)
  await snap('Ahead')
  await click('F1-0018 한 건 제외')
  await contains('.difference', 'F1-0018')
  await click('이전 실험으로')
  await contains('.difference', '6,590')
  log('Removed selection across A/B, before-queue drill-down, two single exclusions and restore in 3D')
  await click('F1-0017')
  await contains('.pick', 'F1-0017')
  await click('전체 22건')
  await el('[aria-label="요청 검색"]').fill('F2-0001')
  await el('.request-list button').first().click()
  await contains('.pick', 'F2-0001')
  await click('지표와 규칙')
  await contains('.rules', '22')
  await snap('Rules')
  await click('닫기')
  await click('재생 시각 직접 입력')
  await el('.clock input').fill('2830')
  await el('.clock input').press('Enter')
  assert.equal(await time(), 2830)
  await contains('.live', '문자 발송소 · 대기 중')
  await click('처음으로')
  assert.equal(await time(), 0)
  await click('다음 사건')
  assert.equal(await time(), 75)
  await click('이전 사건')
  assert.equal(await time(), 0)
  await el('.controls select').selectOption('0.5')
  await click('재생')
  await p.waitForTimeout(1200)
  await click('일시 정지')
  const prev = await time()
  assert.ok(prev >= 490 && prev < 2300)
  await click('구조도')
  await snap('Diagram')
  assert.equal(await time(), prev)
  await p.locator('.wave input').press('End')
  assert.equal(await time(), 17520)
  await p.locator('.wave input').press('Home')
  assert.equal(await time(), 0)
  await click('마을')
  const rect = await el('.town').boundingBox()
  await p.mouse.move(rect.x + 200, rect.y + 200)
  await p.mouse.down()
  await p.mouse.move(rect.x + 304, rect.y + 253, { steps: 6 })
  await p.mouse.up()
  await snap('Rotated')
  await click('전체 맞춤')
  await el('.presets select').selectOption('Concert')
  await p.waitForFunction(() => document.querySelector('.wave input')?.value === '3330')
  const original = await download('exported')
  assert.deepEqual(original, JSON.parse(await readFile('examples/Concert.orbit.json', 'utf8')))
  log(
    'Request ID lookup, timeline, speed, step, rewind, rotation, diagram, browser export equals CLI verified fixture',
  )
  for (const [id, row, t, why] of [
    ['one-ms', 'F1-0002', 225, '226 ms'],
    ['order-103', 'F1-0103', 10325, '10,326 ms'],
  ]) {
    await el('.presets select').selectOption(id)
    await contains('.pick', row)
    assert.equal(await time(), t)
    await contains('.why', why)
    await contains('.why', '1 ms 뒤')
    await snap(id)
    await el('.test-one').click()
    await contains('.difference', '한 건 제외')
    await click('이전 실험으로')
    await contains('.why', why)
    await el('.town').waitFor()
  }
  log('Order rejection evidence in both scenarios, first release and alternate replay')
  await setFile(join(dir, 'exported.json'))
  await contains('.difference', '6,590')
  assert.equal(await time(), 3330)
  for (const mutate of [
    (x) => (x.hashes.B = 'bad'),
    (x) => x.input.A.services[0].slots++,
    (x) => x.arrivals[0].at++,
    (x) => (x.view.id = 'bad'),
    (x) => (x.input.A.pause = { id: 'bad', start: 0, end: 1 }),
  ]) {
    const corrupt = structuredClone(original)
    mutate(corrupt)
    await setFile({
      name: 'invalid.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(corrupt)),
    })
    await el('.lab-error').waitFor()
    await click('안내 닫기')
    assert.equal(await time(), 3330)
  }
  await setFile({ name: 'too-big.json', mimeType: 'application/json', buffer: Buffer.alloc(2000001) })
  await contains('.lab-error', '2 MB')
  await click('안내 닫기')
  assert.deepEqual(await download('unchanged'), original)
  log(
    'File verification and refusal of stale result, changed input, arrival, view, pause target or excess bytes without replacing current session',
  )
  await click('편집기')
  await click('설계 코드')
  await el('textarea').fill('A: web "입구"\nB: api "처리"\nC: worker "발송"\nA -> B -> C')
  await click('설계에 적용')
  await el('[data-pin=C]').waitFor()
  const before = await saved()
  assert.ok(before)
  await el('[aria-label="시작"]').selectOption('A')
  await el('[aria-label="도착"]').selectOption('C')
  await click('부하 실험')
  await el('.player').waitFor()
  await click('이전 실험')
  await contains('.difference', '6,590')
  await click('편집기')
  await click('부하 실험')
  await el('.player').waitFor()
  await click('재생')
  await click('조건 설정')
  await el('.settings').waitFor()
  await el('[aria-label="한 구간 전송 시간"]').fill('40')
  await el('[aria-label="일반 요청 요청 수"]').fill('5001')
  await click('다시 계산')
  await contains('[role=alert]', '5000')
  await el('[aria-label="일반 요청 요청 수"]').fill('14')
  await click('흐름 추가')
  await el('[aria-label="흐름 2 경유지"]').selectOption('B')
  await el('[aria-label="처리 동시 처리 수"]').fill('1')
  await el('[aria-label="처리 건당 시간"]').fill('400')
  await el('[aria-label="처리 대기 한도"]').fill('3')
  await el('[aria-label="중단 대상"]').selectOption('B')
  await click('다시 계산')
  await contains('.inspector', '전체 19건')
  await p.getByRole('button', { name: '재생', exact: true }).waitFor()
  const base = await download('custom')
  assert.equal(base.input.transit, 40)
  assert.equal(base.input.A.pause.id, 'B')
  assert.equal(base.input.A.routes[1].via, 'B')
  await el('[data-pin=B]').click()
  await click('B 만들기')
  await click('설계 코드')
  await el('textarea').fill('A: web "입구"\nC: worker "발송"\nD: api "새 처리"\nA -> D -> C')
  await click('설계에 적용')
  await click('B 조건 확인')
  await click('다시 계산')
  await contains('[role=alert]', '중단')
  await el('[aria-label="중단 대상"]').selectOption('D')
  await click('다시 계산')
  await contains('[role=alert]', '경유지')
  await el('[aria-label="흐름 2 경유지"]').selectOption('D')
  await el('[aria-label="새 처리 동시 처리 수"]').fill('3')
  await snap('Settings')
  await click('다시 계산')
  await contains('.live>b', 'B 현재')
  const after = await download('custom-B')
  assert.deepEqual(after.input.A, base.input.A)
  assert.deepEqual(after.arrivals, base.arrivals)
  assert.equal(after.hashes.A, base.hashes.A)
  assert.equal(after.input.B.pause.id, 'D')
  assert.equal(await saved(), before)
  await click('편집기')
  await p.reload()
  assert.equal(await saved(), before)
  await el('[data-pin=B]').waitFor()
  log(
    'Editing while playing, two flows, transit, pause, setting limits, missing references, isolated B edit, identical arrival table, original autosave and reload',
  )
  await p.close()
  p = await b.newPage({ viewport: { width: 1280, height: 720 }, offline: true })
  watch(p)
  await p.goto(file + '#concert')
  await contains('.difference', '6,590')
  await el('.town').waitFor()
  await view('B')
  await view('A')
  await click('재생')
  await p.waitForTimeout(500)
  await click('일시 정지')
  assert.ok((await time()) > 3330)
  await click('구조도')
  await view('B')
  await click('마을')
  await setFile('examples/Hand-3.orbit.json')
  await contains('.difference', '완료 시각이 같습니다')
  await setFile('examples/Hand-4.orbit.json')
  await contains('.difference', '10 ms 빨리')
  await setFile('examples/Concert.orbit.json')
  await contains('.difference', '6,590')
  assert.deepEqual(await download('offline'), original)
  log(
    'Offline Chrome, inline worker, 3D and diagram, re-import of unchanged and faster counterexamples, exact export',
  )
  await p.close()
  p = await b.newPage({ viewport: { width: 1280, height: 720 }, offline: true })
  watch(p)
  await p.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (k, ...args) {
      return k === 'webgl2' ? null : original.call(this, k, ...args)
    }
  })
  await p.goto(file + '#concert')
  await el('.lost').waitFor()
  await view('B')
  assert.equal(await el('.node').count(), 7)
  await snap('Fallback')
  await view('A')
  await el('.test-one').click()
  await contains('.difference', '825')
  await click('이전 실험으로')
  await contains('.difference', '6,590')
  log('WebGL 2 blocked while offline, fallback and exclusion replay')
  const start = Date.now()
  await setFile('.qa/bench.orbit.json')
  await contains('.inspector', '전체 5000건')
  report.fiveThousandLoadMs = Date.now() - start
  await el('.wave input').press('End')
  await contains('.live', '완료 5000')
  await el('.wave input').press('Home')
  await click('재생')
  await p.waitForTimeout(500)
  await click('일시 정지')
  assert.ok((await time()) > 100)
  log('5,000 arrivals, 60,000 visits on each side, seek to end and rewind, replay')
  assert.deepEqual(errors, [])
  assert.deepEqual(unexpected, [])
  log('No console warning, page error or extra resource request')
} catch (e) {
  console.error(e, errors, unexpected)
  await snap('FAIL')
  process.exitCode = 1
} finally {
  await writeFile(join(dir, 'checks.json'), JSON.stringify(report, null, 2))
  await b.close()
}
