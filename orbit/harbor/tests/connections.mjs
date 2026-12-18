import { chromium } from 'playwright'
import { resolve, join } from 'node:path'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const offline = pathToFileURL(resolve('dist/Orbit-Harbor.html')).href
const entry = process.argv[2] || offline
const dir = resolve(process.argv[4] || '.qa/inspection')
await mkdir(dir, { recursive: true })
// Generate the same topology for a portable regression run without user files.
function atCapacity() {
  const kinds = ['web', 'api', 'db', 'cache', 'queue', 'worker', 'external']
  const nodes = Array.from({ length: 40 }, (_, i) => ({
    id: 'n' + i,
    name: '서비스 ' + i,
    type: kinds[i % 7],
  }))
  const edges = [1, 8, 9]
    .flatMap((step) => nodes.map((n, i) => ({ from: n.id, to: nodes[(i + step) % nodes.length].id })))
    .slice(0, 100)
  return { version: 1, title: '상한 검사', nodes, edges }
}
const data = process.argv[3] ? JSON.parse(await readFile(process.argv[3], 'utf8')) : atCapacity()
const book = JSON.parse(await readFile('Bookshop.json', 'utf8'))
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const warnings = [],
  requests = [],
  checks = []
function watch(p) {
  p.setDefaultTimeout(10000)
  p.on('console', (msg) => {
    if (['error', 'warning'].includes(msg.type())) warnings.push(msg.text().slice(0, 300))
  })
  p.on('pageerror', (e) => warnings.push(e.message))
  p.on('request', (r) => {
    if (![entry, offline].includes(r.url()) && !r.url().startsWith('blob:'))
      requests.push(r.url().slice(0, 180))
  })
}
const p = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
watch(p)
const click = (name, root = p) => root.getByRole('button', { name, exact: true }).click()
const snap = async (name, page = p) => {
  await page.waitForTimeout(280)
  await page.screenshot({ path: join(dir, name + '.png') })
}
const inspect = async (sel, page = p) => {
  await page.locator(sel).click()
  await click('연결 살펴보기', page)
  await page.mouse.move(7, 5)
  await page.locator('.inspection').waitFor()
}
const ids = async (selector, key, page = p) =>
  (await page.locator(selector).evaluateAll((els, k) => els.map((el) => el.dataset[k]), key)).sort()
const saved = () => p.evaluate(() => JSON.parse(localStorage.getItem('orbit.lab.editor.v1')))
const full = async (n, e) => {
  await p.locator('.inspection').waitFor({ state: 'detached' })
  assert.equal(await p.locator('.service').count(), n)
  assert.equal(await p.locator('.edge').count(), e)
}
const download = async (expected) => {
  const dl = p.waitForEvent('download')
  await click('내보내기')
  const path = await (await dl).path()
  assert.deepEqual(JSON.parse(await readFile(path, 'utf8')), expected)
}
const log = (s) => {
  checks.push(s)
  console.log('PASS', s)
}
try {
  await p.goto(entry+'#editor')
  await p.locator('.pin:visible').first().waitFor()
  await full(5, 4)
  assert.equal(await p.locator('.back-to-project').count(), 0)
  const webBounds = await p.locator('[data-pin=web]').boundingBox()
  await p.mouse.click(webBounds.x + webBounds.width/2, webBounds.y + webBounds.height + 86)
  assert.equal(await p.locator('.popup strong').innerText(), '웹')
  await snap('menu')
  await click('연결 살펴보기')
  assert.deepEqual(await ids('.pin', 'pin'), ['order', 'web'])
  await p.keyboard.press('Escape')
  await full(5, 4)
  await inspect('[data-pin=order]')
  await snap('bookshop')
  assert.deepEqual(await ids('.pin:visible', 'pin'), ['db', 'order', 'queue', 'web'])
  assert.deepEqual(await ids('[data-direction=in] .dependency', 'edge'), ['web>order'])
  assert.deepEqual(await ids('[data-direction=out] .dependency', 'edge'), ['order>db', 'order>queue'])
  await download(book)
  assert.equal(await saved(), null)
  assert.ok(await p.getByRole('button', { name: '실행 취소' }).isDisabled())
  await click('구조도')
  assert.deepEqual(await ids('[data-node]', 'node'), ['db', 'order', 'queue', 'web'])
  assert.deepEqual(await ids('[data-link]', 'link'), ['order>db', 'order>queue', 'web>order'])
  await p.locator('[data-edge="order>queue"]').hover()
  assert.equal(
    await p.locator('g[data-link="order>queue"] path').last().getAttribute('stroke'),
    '#008678',
  )
  await click('요청 보내기')
  await full(5, 4)
  await p.locator('.status b').filter({ hasText: '도착 · 알림 서버' }).waitFor()
  assert.deepEqual(await p.locator('.trail span').allTextContents(), [
    '웹',
    '주문 API',
    '메시지 큐',
    '알림 서버',
  ])
  log(
    'building and pin entry, Escape, hover, no autosave or undo change, full download and full route to hidden destination',
  )
  await click('마을')
  await p
    .locator('input[type=file]')
    .setInputFiles(
      process.argv[3] || {
        name: 'limit.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(data)),
      },
    )
  await click('안내 닫기')
  await full(40, 100)
  const denseRow = '.service [title="서비스 24"]'
  await inspect(denseRow)
  assert.match(await p.locator('.inspected p').innerText(), /40개 중 6개/)
  await snap('service-24')
  const neighbors = ['n15', 'n16', 'n23', 'n24', 'n25', 'n32']
  const edges = ['n15>n24', 'n16>n24', 'n23>n24', 'n24>n25', 'n24>n32']
  assert.deepEqual(await ids('.pin', 'pin'), neighbors)
  assert.deepEqual(await ids('.pin:visible', 'pin'), neighbors)
  assert.deepEqual(await ids('[data-direction=in] .dependency', 'edge'), edges.slice(0, 3))
  assert.deepEqual(await ids('[data-direction=out] .dependency', 'edge'), edges.slice(3))
  assert.deepEqual(await saved(), data)
  await download(data)
  await p.locator('[data-edge="n15>n24"]').hover()
  await snap('service-24-highlight')
  await click('설계 코드')
  const text = await p.locator('textarea').inputValue()
  assert.equal(text.split('\n').filter((l) => l.includes(' -> ')).length, 100)
  assert.equal(text.split('\n').filter((l) => l.includes(': ')).length, 40)
  await click('취소')
  await p.setViewportSize({ width: 1280, height: 720 })
  await p.mouse.move(5, 5)
  await snap('service-24-laptop')
  assert.deepEqual(await ids('.pin:visible', 'pin'), neighbors)
  await click('구조도')
  await snap('service-24-diagram')
  assert.deepEqual(await ids('[data-node]', 'node'), neighbors)
  assert.deepEqual(await ids('[data-link]', 'link'), edges)
  assert.equal(await p.locator('.play select').first().locator('option').count(), 40)
  assert.equal(await p.locator('.play select').last().locator('option').count(), 40)
  await p.locator('[data-edge="n16>n24"]').click()
  assert.equal(await p.locator('dialog select').last().locator('option').count(), 40)
  await click('취소')
  await click('전체 설계로 돌아가기')
  await full(40, 100)
  assert.deepEqual(await saved(), data)
  log(
    '40 services and 100 edges, exact service 24 neighbors and directions in both modes, full JSON, full code, edge editor, picker counts and one-click return',
  )
  await inspect(denseRow)
  await p.locator('.center-service').click()
  await click('서비스 편집')
  await p.locator('dialog input').fill('인증 캐시')
  await click('저장', p.locator('dialog'))
  await full(40, 100)
  const renamed = structuredClone(data)
  renamed.nodes.find((n) => n.id === 'n24').name = '인증 캐시'
  assert.deepEqual(await saved(), renamed)
  await download(renamed)
  await click('실행 취소')
  assert.deepEqual(await saved(), data)
  await inspect(denseRow)
  await p.locator('[data-edge="n24>n32"]').click()
  await click('연결 삭제')
  await full(40, 99)
  assert.deepEqual(await saved(), {
    ...data,
    edges: data.edges.filter((e) => !(e.from === 'n24' && e.to === 'n32')),
  })
  await click('실행 취소')
  await inspect(denseRow)
  await p.getByRole('combobox', { name: '시작', exact: true }).selectOption('n0')
  await p.getByRole('combobox', { name: '도착', exact: true }).selectOption('n9')
  await click('요청 보내기')
  await p.locator('.status b').filter({ hasText: '도착 · 서비스 9' }).waitFor()
  await full(40, 100)
  assert.deepEqual(await p.locator('.trail span').allTextContents(), ['서비스 0', '서비스 9'])
  await inspect(denseRow)
  await p.reload()
  await full(40, 100)
  assert.deepEqual(await saved(), data)
  log(
    'rename, edge removal and undo preserve unrelated data, route between two hidden nodes, reload restores all 40/100',
  )
  await click('설계 코드')
  await p
    .locator('textarea')
    .fill(
      'A: web "서점"\nB: api "주문"\nC: db "기록"\nD: cache "독립"\nA -> B -> C -> A\nB -> A\nB -> B',
    )
  await click('설계에 적용')
  await click('구조도')
  await inspect('[data-node=B]')
  assert.deepEqual(await ids('[data-node]', 'node'), ['A', 'B', 'C'])
  assert.deepEqual(await ids('[data-link]', 'link'), ['A>B', 'B>A', 'B>B', 'B>C'])
  assert.deepEqual(await ids('[data-direction=self] .dependency', 'edge'), ['B>B'])
  await snap('cycle')
  await p.keyboard.press('Escape')
  await full(4, 5)
  await inspect('[data-node=D]')
  assert.deepEqual(await ids('[data-node]', 'node'), ['D'])
  assert.deepEqual(await ids('[data-link]', 'link'), [])
  await p.locator('.no-direct').waitFor()
  await click('마을')
  await snap('isolated')
  assert.deepEqual(await ids('.pin:visible', 'pin'), ['D'])
  await click('전체 설계로 돌아가기')
  await full(4, 5)
  log(
    'cycle, reverse pair, self-loop counted once and neighbor-to-neighbor edge excluded, isolated view with explanatory text',
  )
  const local = await browser.newPage({ viewport: { width: 1280, height: 720 }, offline: true })
  watch(local)
  await local.goto(offline+'#editor')
  await inspect('[data-pin=order]', local)
  assert.deepEqual(await ids('.pin:visible', 'pin', local), ['db', 'order', 'queue', 'web'])
  await click('전체 설계로 돌아가기', local)
  assert.equal(await local.locator('.pin').count(), 5)
  await local.close()
  const fallback = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  watch(fallback)
  await fallback.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type === 'webgl2' ? null : orig.call(this, type, ...args)
    }
  })
  await fallback.goto(entry+'#editor')
  await inspect('[data-node=order]', fallback)
  assert.deepEqual(await ids('[data-link]', 'link', fallback), ['order>db', 'order>queue', 'web>order'])
  await click('전체 설계로 돌아가기', fallback)
  assert.equal(await fallback.locator('.node').count(), 5)
  await fallback.close()
  assert.deepEqual(warnings, [])
  assert.deepEqual(requests, [])
  log('offline standalone file, WebGL2 unavailable, no console errors/warnings or resource requests')
  await writeFile(
    join(dir, 'connections.json'),
    JSON.stringify({ entry, browser: browser.version(), checks, warnings, requests }, null, 2),
  )
} catch (e) {
  console.error(e, warnings, requests)
  await snap('failure')
  process.exitCode = 1
} finally {
  await browser.close()
}
