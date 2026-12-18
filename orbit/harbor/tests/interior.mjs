import { chromium } from 'playwright'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const url = process.argv[2] || pathToFileURL(resolve('dist/Orbit-Harbor.html')).href
const dir = process.argv[3] || '.qa/interior'
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const p = await browser.newPage({
  viewport: { width: 852, height: 915 },
  deviceScaleFactor: 2,
  reducedMotion: 'reduce',
  offline: !process.argv[2],
})
p.setDefaultTimeout(7000)
const errors = [],
  photos = []
p.on('pageerror', (e) => errors.push(e.message))
p.on('console', (m) => {
  if (['warning', 'error'].includes(m.type())) errors.push(m.text().slice(0, 400))
})
p.on('request', (r) => {
  if (!r.url().startsWith('blob:') && r.url().split('#')[0] !== url) errors.push(r.url().slice(0, 120))
})
const el = (q) => p.locator(q)
const btn = (name) => p.getByRole('button', { name, exact: true })
const click = (name) => btn(name).click()
const time = async () => Number(await el('.port-timeline input').inputValue())
const active = async () => el('.port-tag').nth(2).textContent()
const tag = async (i) => el('.port-tag').nth(i).textContent()
const ready = async () => {
  await el('.port-tag').first().waitFor()
  await p.evaluate(() => new Promise((d) => requestAnimationFrame(() => requestAnimationFrame(d))))
}
async function go(hash) {
  await p.goto(url + '#' + hash)
  await p.waitForTimeout(100)
  await ready()
}
async function shot(name, w = 852, h = 915) {
  await p.setViewportSize({ width: w, height: h })
  await p.mouse.move(3, 3)
  await p.waitForTimeout(140)
  await ready()
  const details = await el('.port-tag').evaluateAll((els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect()
      return [
        e.textContent,
        getComputedStyle(e).visibility === 'visible' &&
          e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)),
      ]
    }),
  )
  assert(
    details.every(([, visible]) => visible),
    name + ' ' + JSON.stringify(details),
  )
  await p.screenshot({ path: dir + '/' + name + '.png', scale: 'css' })
  photos.push({
    name,
    w,
    h,
    time: await time(),
    hash: p.url().split('#')[1],
    tags: details.map(([t]) => t),
  })
}
async function exported() {
  const wait = p.waitForEvent('download')
  await click('더 보기')
  await click('내보내기')
  return JSON.parse(await readFile(await (await wait).path(), 'utf8'))
}
try {
  await go('collision')
  assert(!(await el('.port-world.interior').count()))
  await click('DB 내부')
  assert(p.url().endsWith('#collision/db'))
  await shot('Main')
  await click('대기 자리 1개 추가')
  await shot('MainSeat')
  await click('다른 타이밍 검증')
  assert.equal(await time(), 30)
  await shot('Wait')
  await shot('Wait-Wide', 1440, 900)
  await shot('Wait-Short', 768, 600)
  await click('처리 2개')
  assert.equal(await time(), 30)
  await shot('Parallel')
  await shot('Parallel-Wide', 1440, 900)
  await click('기본')
  await shot('Rejected')
  await click('대기 1개')
  await click('다음 사건')
  assert.equal(await time(), 40)
  await shot('Deadline')
  await shot('Deadline-Wide', 1440, 900)
  await click('100ms')
  assert.equal(await time(), 40)
  await shot('Released')
  await click('1ms')
  await click('처리 2개')
  await shot('Done')
  assert.equal(await time(), 40)
  console.log('PASS 3 ms and 4 ms, camera and equipment states, one/queue/two, short and wide')
  await go('timing/one/21/30/1/31')
  assert.equal(await tag(0), '결제거절')
  assert.equal(await tag(1), '정산DB 처리 중')
  assert.match(await active(), /대기 자리 없음/)
  await shot('Reverse')
  await go('timing/queue/20/30/1/15')
  assert.equal(await tag(0), '결제API 처리 중')
  assert.equal(await tag(1), '정산도착 전')
  await shot('Before')
  await go('timing/queue/29/30/1/39')
  assert.equal(await tag(0), '결제대기 중')
  await shot('ShortWait')
  const old = await exported()
  assert.equal(old.view.id, 'F1-0001')
  await click('항구 전경')
  await ready()
  assert(p.url().endsWith('/port'))
  assert.deepEqual(await exported(), old)
  await p.reload()
  await ready()
  assert.equal(await el('.port-world.interior').count(), 0)
  await click('DB 내부')
  await p.reload()
  await ready()
  assert.equal(await tag(0), '결제대기 중')
  assert.deepEqual(await exported(), old)
  await click('이전 사건')
  assert.equal(await time(), 30)
  await click('다음 사건')
  assert.equal(await time(), 39)
  await click('다음 사건')
  assert.equal(await tag(0), '결제DB 처리 중')
  assert.equal(await time(), 40)
  await go('timing/queue/29/40/1/50')
  await el('.flow1 .lane-work').click()
  assert.equal(await time(), 49)
  assert.equal(await tag(1), '정산DB 처리 중')
  await shot('LastTick')
  await p.keyboard.press('Tab')
  await p.keyboard.press('Enter')
  assert.equal(await time(), 50)
  assert.equal(await tag(1), '정산기한 초과')
  assert.match(await active(), /처리 0\/1.*대기 0\/1/)
  await shot('ExpiredDuringWork')
  console.log(
    'PASS exact export, refresh, transfer, reversed refusal, waiting 0.1 ms and expiry while working',
  )
  let n = 0
  for (const instant of [0, 15, 29.9, 30, 33, 39.9, 40, 50, 530]) {
    await go('timing/queue/20/30/1/' + instant)
    for (const key of ['처리 2개', '대기 1개', '기본', '100ms', '1ms', '대기 1개']) {
      for (const keyboard of [false, true]) {
        if (keyboard) {
          await btn(key).focus()
          await p.keyboard.press('Enter')
        } else await click(key)
        assert.equal(await time(), instant)
        n++
      }
    }
  }
  await go('timing/queue/30/40/100/60')
  await click('1ms')
  assert.equal(await time(), 50)
  await go('timing/queue/30/40/100/1160')
  await click('처리 2개')
  assert.equal(await time(), 1150)
  console.log('PASS', n, 'fixed-time switches and short/full range clamping')
  await go('timing')
  await shot('Timing-Initial', 852, 915)
  await click('보기 설정')
  await click('경로도')
  await el('.port-plan').waitFor()
  await click('다음 사건')
  await click('보기 설정')
  await click('3D')
  await ready()
  assert.equal(await time(), 40)
  assert.equal(await tag(1), '정산기한 초과')
  await p.evaluate(() => {
    const ext = document.querySelector('canvas').getContext('webgl2').getExtension('WEBGL_lose_context')
    ext.loseContext()
    setTimeout(() => ext.restoreContext(), 680)
  })
  await el('.port-plan').waitFor()
  await ready()
  assert.equal(await time(), 40)
  assert.equal(await tag(1), '정산기한 초과')
  await click('이전 사건')
  await el('canvas').focus()
  await p.keyboard.press('ArrowLeft')
  await p.keyboard.press('+')
  await p.waitForTimeout(110)
  await p.screenshot({ path: dir + '/Rotated.png', scale: 'css' })
  await p.keyboard.press('Home')
  await ready()
  await click('선택 요청 따라가기')
  await el('.port-note').waitFor()
  await p.keyboard.press('Escape')
  await el('.port-note').waitFor({ state: 'hidden' })
  console.log('PASS section → diagram → section, WebGL restoration, rotate and follow')
  assert.deepEqual(errors, [])
} finally {
  await writeFile(
    dir + '/frames.json',
    JSON.stringify({ browser: browser.version(), photos, errors }, null, 2),
  )
  await browser.close()
}
