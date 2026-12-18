import { chromium } from 'playwright'
import { resolve, join } from 'node:path'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const offline = pathToFileURL(resolve('dist/Orbit-Harbor.html')).href
const entry = process.argv[2] || offline
const dir = resolve(process.argv[3] || '.qa/run')
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const messages = [],
  errors = [],
  external = [],
  results = []
const log = (s) => {
  console.log('PASS', s)
  results.push(s)
}
function watch(page) {
  page.setDefaultTimeout(7000)
  page.on('console', (m) => {
    if (['warning', 'error'].includes(m.type())) messages.push(m.text().slice(0, 500))
  })
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('request', (req) => {
    if (![entry, offline].includes(req.url()) && !req.url().startsWith('blob:'))
      external.push(req.url().slice(0, 150))
  })
}
const p = await browser.newPage({ viewport: { width: 1487, height: 1058 }, acceptDownloads: true })
watch(p)
const snap = async (name, page = p) => {
  await page.waitForTimeout(245)
  await page.screenshot({ path: join(dir, name + '.png'), animations: 'disabled' })
}
const btn = (name, root = p) => root.getByRole('button', { name, exact: true })
const click = async (name, root) => btn(name, root).click()
const dialog = p.locator('dialog')
const choose = (name, id) => p.getByRole('combobox', { name, exact: true }).selectOption(id)
const submit = (name) => click(name, dialog)
const saved = () => p.evaluate(() => JSON.parse(localStorage.getItem('orbit.lab.editor.v1')))
const expectCount = async (n, e) => {
  await p.waitForFunction(
    ([n, e]) =>
      document.querySelectorAll('.service').length === n &&
      document.querySelectorAll('.edge').length === e,
    [n, e],
  )
}
const code = async (s) => {
  await click('설계 코드')
  await p.locator('textarea').fill(s)
  await submit('설계에 적용')
  await dialog.waitFor({ state: 'hidden' })
}
const stamp = async (w, h) => {
  await p.setViewportSize({ width: w, height: h })
  await p.waitForTimeout(210)
}
const assertPins = async (n = 0) => {
  const pins = await p
    .locator('.pin:visible')
    .evaluateAll((els) =>
      els.map((el) => ({ id: el.dataset.pin, ...el.getBoundingClientRect().toJSON() })),
    )
  assert.ok(pins.length >= n, 'labels ' + JSON.stringify(pins))
  for (const a of pins)
    for (const b of pins)
      if (a !== b)
        assert.ok(
          a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top,
          'label overlap',
        )
  return pins.length
}
const drag = async (x, y, dx, dy) => {
  await p.mouse.move(x, y)
  await p.mouse.down()
  await p.mouse.move(x + dx, y + dy, { steps: 8 })
  await p.mouse.up()
  await p.waitForTimeout(160)
}
const waitText = async (s) => {
  await p.locator('.status b').filter({ hasText: s }).waitFor()
}
const pin = (id) => p.locator('[data-pin="' + id + '"]')
const link = (a, b) => p.locator('.edge[title="' + a + ' → ' + b + '"]')
const example = '온라인 서점'
try {
  await p.goto(entry+'#editor')
  assert.equal(await p.title(), 'Orbit Harbor · 결제와 정산')
  assert.equal(p.url(), entry+'#editor')
  await p.locator('canvas').waitFor()
  await expectCount(5, 4)
  assert.equal(await p.locator('.service.selected b').innerText(), '주문 API')
  assert.equal(await p.locator('vite-error-overlay,nextjs-portal').count(), 0)
  await assertPins(5)
  log('identity, meaningful first screen, five pins, four edges, selected API, no framework overlay')
  for (const [w, h] of [
    [1487, 1058],
    [1280, 720],
    [1440, 900],
  ]) {
    await stamp(w, h)
    await assertPins(5)
    await snap('01-Bookshop-' + w)
    const ui = await p.evaluate(() =>
      ['.play', '.camera', '.modes', '.history'].map((sel) =>
        document.querySelector(sel).getBoundingClientRect().toJSON(),
      ),
    )
    assert.ok(ui[0].right < ui[1].left && ui[2].right < ui[3].left)
  }
  log('reference size, laptop and standard desktop layouts')
  const webBounds = await p.locator('[data-pin=web]').boundingBox()
  await p.mouse.click(webBounds.x + webBounds.width/2, webBounds.y + webBounds.height + 86)
  await p.locator('.popup strong').filter({ hasText: '웹' }).waitFor()
  await p.keyboard.press('Escape')
  await pin('order').click()
  await click('여기서 연결')
  await pin('db').click()
  await p.locator('.notice').filter({ hasText: '이미' }).waitFor()
  await click('안내 닫기')
  await expectCount(5, 4)
  log('3D building raycast, pin menu and duplicate edge rejection')
  await click('요청 보내기')
  await waitText('웹 → 주문 API')
  await p.waitForTimeout(404)
  await snap('02-Request')
  await waitText('주문 API → 메시지 큐')
  await p.waitForTimeout(393)
  await snap('03-Branch')
  assert.ok(
    await p.evaluate(
      () =>
        document.querySelector('.status').getBoundingClientRect().right <=
        document.querySelector('main').getBoundingClientRect().left,
    ),
    'status stays off the island',
  )
  await click('구조도')
  await waitText('메시지 큐 → 알림 서버')
  await p.waitForTimeout(680)
  await snap('04-Route')
  await waitText('도착 · 알림 서버')
  await click('재생 상태 닫기')
  await choose('시작', 'db')
  await click('요청 보내기')
  await waitText('도달 불가')
  await snap('05-Unreachable')
  await choose('시작', 'web')
  await choose('도착', 'web')
  await click('요청 보내기')
  await waitText('시작과 도착')
  await choose('도착', 'notify')
  await click('마을')
  log('actual route segment and arrival states across views, unreachable and identical endpoints')
  await click('새 설계')
  await dialog.locator('input').fill('도서 대출')
  await submit('빈 설계 만들기')
  await expectCount(0, 0)
  await snap('06-Empty')
  await click('서비스 추가')
  await dialog.locator('input').fill('대출 화면')
  await submit('웹 서비스')
  await submit('추가')
  await expectCount(1, 0)
  await click('추가')
  await dialog.locator('input').fill('대출 화면')
  await submit('추가')
  await p.getByRole('alert').filter({ hasText: '이미' }).waitFor()
  await dialog.locator('input').fill('대출 API')
  await submit('추가')
  await expectCount(2, 0)
  await pin('web').click()
  await click('여기서 연결')
  await pin('api').click()
  await expectCount(2, 1)
  await click('추가')
  await dialog.locator('input').fill('대출 기록')
  await submit('추가')
  await click('연결 추가')
  await choose('보내는 서비스', 'api')
  await choose('받는 서비스', 'api2')
  await submit('연결')
  await expectCount(3, 2)
  await pin('api2').click()
  await click('서비스 편집')
  await dialog.locator('input').fill('대출 DB')
  await submit('데이터베이스')
  await submit('저장')
  await p.locator('.service.db,.service .db').first().waitFor()
  await click('도서 대출')
  await dialog.locator('input').fill('동네 도서관')
  await submit('저장')
  log('new empty design, service creation, validation, direct and dialog links, type and title edits')
  const before = await pin('api').boundingBox()
  await drag(510, 595, 180, 68)
  await assertPins()
  await snap('07-Rotated')
  const after = await pin('api').boundingBox()
  assert.notDeepEqual(before, after)
  await click('확대')
  await click('축소')
  await click('전체 맞춤')
  await p.waitForTimeout(180)
  const restored = await pin('api').boundingBox()
  assert.ok(Math.abs(restored.x - before.x) < 2 && Math.abs(restored.y - before.y) < 2)
  await p.keyboard.down('Shift')
  await drag(530, 489, 52, 33)
  await p.keyboard.up('Shift')
  assert.ok((await pin('api').boundingBox()).x - restored.x > 45)
  await click('전체 맞춤')
  await click('구조도')
  await p.locator('[data-node="api2"]').filter({ hasText: '대출 DB' }).waitFor()
  await choose('시작', 'web')
  await choose('도착', 'api2')
  await click('요청 보내기')
  await waitText('이동 중')
  await link('대출 API', '대출 DB').click()
  await submit('연결 삭제')
  await expectCount(3, 1)
  assert.equal(await p.locator('.status').count(), 0)
  await click('요청 보내기')
  await waitText('도달 불가')
  await click('실행 취소')
  await expectCount(3, 2)
  await click('다시 실행')
  await expectCount(3, 1)
  await p.keyboard.press('Control+z')
  await expectCount(3, 2)
  await click('요청 보내기')
  await waitText('도착 · 대출 DB')
  await p.reload()
  await expectCount(3, 2)
  assert.equal(await p.locator('.title b').innerText(), '동네 도서관')
  log('rotation, zoom, pan, fit, mode switch, disconnect mid-flight, undo/redo, keyboard and autosave')
  await p.locator('.service button').filter({ hasText: '대출 API' }).first().click()
  await p.locator('.popup').getByText('삭제').click()
  await submit('삭제')
  await expectCount(2, 0)
  await click('실행 취소')
  await expectCount(3, 2)
  await click('설계 코드')
  await p.locator('textarea').fill('A: web "화면"\nflowchart LR\nA --> B')
  await submit('설계에 적용')
  await p.getByRole('alert').filter({ hasText: '2행' }).waitFor()
  await snap('08-Syntax')
  await submit('예제 넣기')
  assert.match(await p.locator('textarea').inputValue(), /주문 API/)
  await submit('현재 설계로 복원')
  assert.match(await p.locator('textarea').inputValue(), /대출 DB/)
  await submit('취소')
  await expectCount(3, 2)
  log('middle deletion removes both connections, undo, line error, example and code restore')
  await code('A -> B -> C -> A')
  await expectCount(3, 3)
  await choose('시작', 'C')
  await choose('도착', 'B')
  await click('요청 보내기')
  await waitText('C → A')
  await click('구조도')
  await snap('09-Cycle')
  await click('재생 중지')
  await code('A -> B\nA -> C\nB -> D\nC -> D')
  await choose('시작', 'A')
  await choose('도착', 'D')
  await click('요청 보내기')
  await waitText('A → B')
  assert.deepEqual(await p.locator('.trail span').allTextContents(), ['A', 'B', 'D'])
  await p.waitForTimeout(632)
  await snap('10-Diamond')
  await click('재생 중지')
  await code('A -> B -> A\nB -> B\nC: cache "독립 캐시"')
  await expectCount(3, 3)
  const d = await p
    .locator('g[data-link] path:last-of-type')
    .evaluateAll((els) => els.map((el) => el.getAttribute('d')))
  assert.equal(d.length, 3)
  assert.ok(d.every((line) => line.length > 24 && !line.includes('NaN')))
  const clearEnds = await p.evaluate(() =>
    [...document.querySelectorAll('g[data-link]')].every((el) => {
      const path = el.querySelector('path')
      const end = path.getPointAtLength(path.getTotalLength()).matrixTransform(path.getScreenCTM())
      const dest = el.dataset.link.split('>')[1]
      const box = document.querySelector('[data-node="' + dest + '"]').getBoundingClientRect()
      const gap = Math.max(end.x - box.right, box.left - end.x, box.top - end.y, end.y - box.bottom)
      return gap > 0 && gap < 16
    }),
  )
  assert.ok(clearEnds, 'arrowheads should point just outside destination boxes')
  await snap('11-Reverse')
  await choose('시작', 'B')
  await choose('도착', 'A')
  await click('요청 보내기')
  await waitText('B → A')
  await click('재생 중지')
  log('A-B-C-A cycle, tie in diamond uses B, isolated cache, reverse lane and self-loop')
  const custom = [
    'catalog: web "도서 검색"',
    'loan: api "대출 API"',
    'library: db "대출 DB"',
    'hold: queue "예약 큐"',
    'search: api "검색 API"',
    'cache: cache "검색 캐시"',
    'sms: worker "문자 발송"',
    'catalog -> loan',
    'loan -> library',
    'loan -> hold',
    'hold -> sms',
    'catalog -> search -> cache',
  ].join('\n')
  await code(custom)
  await click('마을')
  await pin('sms').click()
  await click('서비스 편집')
  await dialog.locator('input').fill('반납 알림')
  await submit('저장')
  await choose('시작', 'catalog')
  await choose('도착', 'sms')
  await click('요청 보내기')
  await waitText('이동 중')
  await p.waitForTimeout(430)
  await snap('12-Library')
  await click('구조도')
  await waitText('대출 API → 예약 큐')
  await p.waitForTimeout(496)
  await snap('13-Library-Route')
  await waitText('도착 · 반납 알림')
  const dl = p.waitForEvent('download')
  await click('내보내기')
  const out = join(dir, 'Library.json')
  await (await dl).saveAs(out)
  const exported = JSON.parse(await readFile(out, 'utf8'))
  assert.deepEqual(exported, await saved())
  await click('동네 도서관')
  await submit('온라인 서점 예시 열기')
  await submit('예시 열기')
  await btn(example).waitFor()
  const data = await saved()
  const file = p.locator('input[type=file]')
  for (const s of [
    '{bad',
    JSON.stringify({ ...data, edges: [{ from: 'web', to: 'bogus' }] }),
    JSON.stringify({ ...data, version: 2 }),
  ]) {
    await file.setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from(s) })
    await p.locator('.notice').waitFor()
    assert.deepEqual(await saved(), data)
    await click('안내 닫기')
  }
  await file.setInputFiles(out)
  await btn('동네 도서관').waitFor()
  await p.locator('.notice').filter({ hasText: '불러왔어요' }).waitFor()
  assert.deepEqual(await saved(), exported)
  await click('안내 닫기')
  log(
    'edited library export matches autosave, example restored, malformed, dangling edge and wrong version rejected, valid import restores exact design',
  )
  await code(`web: web "예매 웹"
seats: api "좌석 API"
db: db "좌석 DB"
queue: queue "공연 알림 큐"
login: api "로그인 API"
sms: worker "공연 안내 발송"
otp: worker "인증번호 발송"
web -> seats -> db
seats -> queue -> sms
web -> login -> otp`)
  await click('마을')
  await assertPins(7)
  await pin('seats').click()
  await click('여기서 연결')
  await pin('sms').click()
  await choose('시작', 'web')
  await choose('도착', 'sms')
  const resting = await pin('otp').boundingBox()
  await click('요청 보내기')
  await p.waitForFunction(
    () => Number(getComputedStyle(document.querySelector('[data-pin=otp]')).opacity) < 0.16,
  )
  await p.screenshot({ path: join(dir, 'direct.png') })
  await waitText('도착 · 공연 안내 발송')
  assert.equal(await pin('otp').evaluate((el) => getComputedStyle(el).opacity), '1')
  assert.deepEqual(await pin('otp').boundingBox(), resting)
  await click('구조도')
  log(
    'direct road is used, intersecting label fades only while crossing, then recovers its opacity at the same position',
  )
  await code(
    'A: web "방문자"\nB: api "인증"\nC: db "회원"\nD: queue "메일 대기"\nE: worker "가입 안내"\nF: external "결제사"\nG: cache "세션"\nH: worker "영수증"\nI: api "주문"\nJ: db "배송지"\nK: api "관리자"\nL: api "동기화"\nA -> B -> C\nB -> D -> E\nA -> I -> F -> H -> D\nB -> G -> B\nI -> J\nK -> L -> J',
  )
  await expectCount(12, 13)
  await click('마을')
  await snap('14-Twelve')
  await assertPins(6)
  await drag(510, 555, 229, 52)
  await assertPins()
  await snap('15-Twelve-Rotated')
  await click('구조도')
  await snap('16-Twelve-Diagram')
  await stamp(390, 844)
  await click('목록')
  await p.locator('aside').waitFor()
  await snap('17-Narrow')
  log('12 services, 13 connections, repeated types, alternative view and narrow-screen drawer')
  const sandbox = await browser.newContext({ offline: true, viewport: { width: 1280, height: 720 } })
  const local = await sandbox.newPage()
  watch(local)
  await local.goto(offline+'#editor')
  await local.locator('canvas').waitFor()
  await local.locator('.pin:visible').first().waitFor()
  await click('요청 보내기', local)
  await local.locator('.status b').filter({ hasText: '도착 · 알림 서버' }).waitFor()
  await click('구조도', local)
  await local.locator('.node').first().waitFor()
  await sandbox.close()
  log('file URL, offline context, standalone village, complete message and diagram')
  const alt = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  watch(alt)
  await alt.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      return type === 'webgl2' ? null : original.call(this, type, ...rest)
    }
  })
  await alt.goto(entry+'#editor')
  await alt.locator('.fallback').waitFor()
  await click('추가', alt)
  await alt.locator('dialog input').fill('임시 저장소')
  await click('캐시', alt.locator('dialog'))
  await click('추가', alt.locator('dialog'))
  await alt.locator('.node').filter({ hasText: '임시 저장소' }).waitFor()
  await snap('18-No-WebGL', alt)
  log('WebGL2 unavailable, diagram appears and editing remains usable')
  assert.deepEqual(messages, [])
  assert.deepEqual(errors, [])
  assert.deepEqual(external, [])
  log('no console warnings/errors, page errors or additional resource requests')
  await writeFile(
    join(dir, 'results.json'),
    JSON.stringify({ entry, browser: browser.version(), results, messages, errors, external }, null, 2),
  )
} catch (e) {
  console.error(e, messages, errors, external)
  await snap('failure')
  process.exitCode = 1
} finally {
  await browser.close()
}
