import { chromium } from 'playwright'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
const dir = '.qa/scan'
await mkdir(dir, { recursive: true })
const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const p = await b.newPage({ viewport: { width: 1280, height: 720 }, offline: true })
const errors = [],
  checks = []
p.setDefaultTimeout(10000)
p.on('pageerror', (e) => errors.push(e.message))
p.on('console', (m) => {
  if (['error', 'warning'].includes(m.type())) errors.push(m.text())
})
const el = (sel) => p.locator(sel)
const click = (name) => p.getByRole('button', { name, exact: true }).click()
const input = (name) => p.getByLabel(name, { exact: true })
const snap = async (n) => {
  await p.mouse.move(3, 4)
  await p.waitForTimeout(200)
  await p.screenshot({ path: dir + '/' + n + '.png' })
}
const wait = async (selector, part) => el(selector).filter({ hasText: part }).first().waitFor()
const ready = async () => {
  await el('.loading').waitFor({ state: 'hidden' })
  await el('.live').waitFor()
}
async function scan(id) {
  await click('실패 구간 찾기')
  await el('.range-result').waitFor()
  assert.equal(await input('검사 서비스').inputValue(), id)
}
async function download(name) {
  const wait = p.waitForEvent('download')
  await click('내보내기')
  const path = dir + '/' + name + '.json'
  await (await wait).saveAs(path)
  execFileSync(process.execPath, ['dist/orbit-replay.mjs', path])
  return JSON.parse(await readFile(path, 'utf8'))
}
const log = (s) => {
  checks.push(s)
  console.log('PASS', s)
}
try {
  await p.goto(pathToFileURL(resolve('dist/Orbit-Harbor.html')).href+'#editor')
  await click('부하 실험')
  await ready()
  const saved = await download('current')
  await scan('notify')
  await input('검사 서비스').selectOption('order')
  await input('시작(ms)').fill('0')
  await click('전부 검사')
  await wait('[role=alert]', '60,000')
  await input('시작(ms)').fill('101')
  await input('끝(ms)').fill('104')
  await click('전부 검사')
  await wait('.range-result', '4개')
  await click('102 → 103')
  await ready()
  const custom = await download('orders')
  assert.deepEqual(custom.arrivals, saved.arrivals)
  assert.equal(custom.input.A.services[1].ms, 102)
  assert.equal(custom.input.B.services[1].ms, 103)
  await click('이전 실험')
  await ready()
  assert.deepEqual(await download('restored'), saved)
  log('Custom service sweep, integer range, adjacent replay and exact undo')
  await el('.presets select').selectOption('collision')
  await wait('.pick', 'F2-0001')
  assert.equal(await el('.wave input').inputValue(), '3')
  await snap('Collision')
  await wait('[data-pin=db]', '거절')
  assert.equal((await el('.failure-ticks').getAttribute('d')).split('M').length - 1, 12)
  await click('다음 사건')
  assert.equal(await el('.failed-now').count(), 0)
  await click('구조도')
  const box = await el('.wave input').boundingBox()
  await p.mouse.click(box.x + (box.width * 13) / 114, box.y + box.height / 2)
  await wait('.pick', 'F2-0002')
  await wait('[data-node=db]', '거절')
  assert.equal(await el('.wave input').inputValue(), '13')
  await click('마을')
  await el('.presets select').selectOption('collision')
  await wait('.pick', 'F2-0001')
  log('Timeline marks jump to exact failure and label clears after the event in both views')
  await scan('pay')
  await snap('Scan-1280')
  assert.deepEqual(await el('.fraction span').allTextContents(), [
    '0 / 24',
    '12 / 24',
    '0 / 24',
    '0 / 24',
    '0 / 24',
  ])
  await p.setViewportSize({ width: 1440, height: 900 })
  await snap('Scan-1440')
  await click('1 → 2')
  await ready()
  const pair = await download('collision')
  assert.deepEqual(pair, JSON.parse(await readFile('examples/collision.orbit.json', 'utf8')))
  await scan('pay')
  await click('2 → 3')
  await ready()
  assert.deepEqual((await download('recovery')).view, { side: 'A', id: 'F2-0001', time: 3 })
  await wait('.difference', '거절 → 완료')
  await click('이전 실험')
  await ready()
  log('Offline 0→12→0→0→0, 1→2 and 2→3, earliest differing request at 3ms, CLI verification')
  await el('.presets select').selectOption('one-ms')
  await wait('.pick', 'F1-0002')
  await scan('db')
  await click('100 → 101')
  await ready()
  assert.deepEqual(
    await download('db'),
    JSON.parse(await readFile('examples/one-ms.orbit.json', 'utf8')),
  )
  log('DB 100→101 matches CLI verified experiment')
  await el('input[type=file]').setInputFiles('.qa/bench.orbit.json')
  await wait('.inspector', '전체 5000건')
  await scan('s11')
  await input('시작(ms)').fill('1')
  await input('끝(ms)').fill('21')
  await click('전부 검사')
  await wait('[role=alert]', '20개')
  await input('끝(ms)').fill('20')
  await click('전부 검사')
  await click('검사 취소')
  assert.equal(await el('.range-result').count(), 0)
  await click('전부 검사')
  await click('닫기')
  await p.waitForTimeout(500)
  assert.deepEqual(
    await download('cancelled'),
    JSON.parse(await readFile('.qa/bench.orbit.json', 'utf8')),
  )
  log('Budget rejection, active cancellation, close and retained state on 60,000 stages')
  for (const [name, id, time] of [
    ['collision', 'F2-0001', 3],
    ['one-ms', 'F1-0002', 225],
    ['order-103', 'F1-0103', 10325],
    ['concert', 'F2-0001', 3330],
  ]) {
    const q = await b.newPage({ offline: true, viewport: { width: 1280, height: 720 } })
    await q.goto(pathToFileURL(resolve('dist/Orbit-Harbor.html')).href + '#' + name)
    if (name === 'collision') { await q.getByRole('button',{name:'실험 도구',exact:true}).click(); await q.getByRole('button',{name:'부하 실험 · 조건 설정',exact:true}).click() }
    await q.locator('.pick').filter({ hasText: id }).waitFor()
    assert.equal(await q.locator('.wave input').inputValue(), String(time))
    await q.close()
  }
  log('Four direct entry links in new offline tabs')
  assert.deepEqual(errors, [])
  await writeFile(
    dir + '/checks.json',
    JSON.stringify({ browser: b.version(), checks, errors }, null, 2),
  )
} catch (e) {
  console.error(e, errors)
  await snap('FAIL')
  process.exitCode = 1
} finally {
  await b.close()
}
