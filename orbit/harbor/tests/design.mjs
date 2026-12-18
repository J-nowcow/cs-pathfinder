import assert from 'node:assert/strict'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'

const original = process.argv[2]
assert(original, 'Pass the preserved Harbor HTML as the first argument')
const dir = resolve(process.argv[3] ?? '.qa/design')
await mkdir(dir, { recursive: true })
const current = resolve(process.argv[4] ?? 'dist/Orbit-Harbor.html')
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const errors = []
const records = []
const requests = []
const entry = pathToFileURL(current).href
const subject = 'http://127.0.0.1:56174/orbit/paths#/cases'

function evidence(page) {
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (msg) => {
    if (['warning', 'error'].includes(msg.type())) errors.push(msg.text())
  })
}
async function snapshot(page, name) {
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: resolve(dir, name + '.png') })
}
async function download(page) {
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: '더 보기', exact: true }).click()
  await page.getByRole('button', { name: '내보내기', exact: true }).click()
  return JSON.parse(await readFile(await (await pending).path(), 'utf8'))
}
function button(page, name) {
  return page.getByRole('button', { name, exact: true })
}
async function readStatus(page) {
  return (await page.locator('.port-head [role=status]').innerText()).replace(/\s+/g, ' ')
}
async function time(page) {
  return page.getByRole('slider', { name: '재생 시각' }).evaluate((range) => range.valueAsNumber)
}
async function bounds(page, mode) {
  const measurements = await page.evaluate(() => ({
    width: innerWidth,
    height: innerHeight,
    scroll: document.querySelector('#root > div').scrollWidth,
    header: document.querySelector('.orbit-header').getBoundingClientRect().height,
    cases: document.querySelector('.orbit-cases').getBoundingClientRect().toJSON(),
    result: document.querySelector('.port-panel')?.getBoundingClientRect().bottom,
    stage: document.querySelector('.port-world')?.getBoundingClientRect().top,
  }))
  assert(measurements.scroll <= measurements.width, JSON.stringify({ mode, ...measurements }))
  assert(measurements.cases.left >= 0 && measurements.cases.right < measurements.width)
  if (measurements.result && measurements.stage && mode === 'harbor')
    assert(measurements.result <= measurements.stage)
  records.push({ mode, ...measurements })
}
async function checkHarborControls(page) {
  const layout = await page.evaluate(() => {
    const rect = (element) => element.getBoundingClientRect().toJSON()
    const header = rect(document.querySelector('.port-nav'))
    const buttons = [...document.querySelectorAll('.port-nav button, .orbit-cases')].map((element) => {
      const bounds = rect(element)
      const target = document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
      return {
        name: element.getAttribute('aria-label') ?? element.textContent.trim(),
        hit: element.contains(target),
        ...bounds,
      }
    })
    const result = rect(document.querySelector('.port-head [role=status]'))
    const options = rect(document.querySelector('.port-choices'))
    return { size: [innerWidth, innerHeight], header, buttons, result, options }
  })
  for (const btn of layout.buttons) {
    assert(
      btn.top >= layout.header.top && btn.bottom <= layout.header.bottom && btn.hit,
      JSON.stringify({ size: layout.size, btn }),
    )
  }
  const menu = layout.buttons.find((btn) => btn.name === '더 보기')
  assert(menu.width >= 40 && menu.height >= 40)
  assert(layout.result.bottom <= layout.options.top, JSON.stringify(layout))
  records.push({ mode: 'header-and-result-hit-targets', ...layout })
}
try {
  const context = await browser.newContext({
    viewport: { width: 850, height: 902 },
    deviceScaleFactor: 2,
    offline: true,
    reducedMotion: 'reduce',
  })
  const old = await context.newPage()
  await old.goto(pathToFileURL(resolve(original)).href + '#collision')
  await old.locator('.port-tag').first().waitFor()
  await snapshot(old, 'before-split-850')
  const previous = await download(old)
  await button(old, '대기 자리 1개 추가').click()
  const repaired = await download(old)
  await old.close()

  const page = await context.newPage()
  evidence(page)
  page.on('request', (request) => {
    if (!request.url().startsWith(entry) && !request.url().startsWith('blob:'))
      requests.push(request.url())
  })
  await page.goto(entry + '#collision')
  await page.locator('.port-tag').first().waitFor()
  await bounds(page, 'harbor')
  assert.equal(await time(page), 3)
  assert.match(await page.locator('h1').innerText(), /정산 12건 거절/)
  assert.doesNotMatch(await readStatus(page), /→/)
  assert.deepEqual(await download(page), previous)
  assert.equal(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches), true)
  await snapshot(page, 'after-split-850')
  const canvas = page.locator('.port-world > canvas')
  const still = await canvas.screenshot()
  await page.waitForTimeout(160)
  assert(still.equals(await canvas.screenshot()), 'Reduced motion keeps the idle 3D sea still')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const animated = await canvas.screenshot()
  await page.waitForTimeout(240)
  assert(
    !animated.equals(await canvas.screenshot()),
    'The sea animates with the default motion preference',
  )
  records.push({ mode: 'motion-preference', idleStill: true, defaultAnimated: true })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.keyboard.press('Escape')
  const cases = page.getByRole('link', { name: '사건 목록 (새 탭)' })
  assert.equal(await cases.getAttribute('href'), './Orbit.html#/cases')
  assert.equal(await cases.getAttribute('target'), '_blank')
  await cases.focus()
  assert.equal(await cases.evaluate((el) => getComputedStyle(el).outlineWidth), '2px')
  await snapshot(page, 'after-keyboard-focus')

  const fixed = ['.port-acts .port-primary', '.port-chart', '.port-timeline']
  const positions = () =>
    page.evaluate(
      (selectors) =>
        selectors.map((selector) => {
          const { x, y, width, height } = document.querySelector(selector).getBoundingClientRect()
          return [x, y, width, height]
        }),
      fixed,
    )
  const beforePositions = await positions()
  await button(page, '대기 자리 1개 추가').focus()
  await page.keyboard.press('Enter')
  assert.equal(await time(page), 3)
  assert.equal(
    await page.evaluate(() => document.activeElement.closest('button')?.textContent.trim()),
    '대기 자리 1개 빼기',
  )
  assert.match(
    await readStatus(page),
    /정산 거절 12건 → 0건 · 대기 자리 1개 추가 3ms에 거절됐던 첫 정산 요청은 변경 후 1ms 기다립니다\./,
  )
  assert.deepEqual(await positions(), beforePositions)
  records.push({
    mode: 'fixed-layout-toggle',
    selectors: fixed,
    before: beforePositions,
    after: await positions(),
  })
  await snapshot(page, 'after-comparison-850')
  assert.deepEqual(await download(page), repaired)
  await button(page, '변경 전').focus()
  await page.keyboard.press('Enter')
  assert.equal(await time(page), 3)
  assert.equal(
    await page.evaluate(() => document.activeElement.closest('button')?.textContent.trim()),
    '변경 후',
  )
  assert.match(await page.locator('h1').innerText(), /정산 12건 거절/)
  await page.keyboard.press('Enter')
  assert.equal(await time(page), 3)
  assert.match(await page.locator('h1').innerText(), /24건 모두 완료/)
  await button(page, '1ms').click()
  assert.match(await readStatus(page), /정산 거절 0건 유지 · 결제 처리 2ms → 1ms/)
  await button(page, '변경 전').click()
  assert.equal(await button(page, '2ms').getAttribute('aria-pressed'), 'true')
  assert.equal(await button(page, '대기 자리 1개 빼기').count(), 1)
  assert.equal(await time(page), 3)

  await button(page, '3ms 보기').focus()
  await page.keyboard.press('Enter')
  assert.equal(await button(page, '3ms 보기').getAttribute('aria-current'), 'time')
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), '3ms 보기')
  await button(page, '다른 타이밍 검증').focus()
  await page.keyboard.press('Enter')
  assert.equal(await page.evaluate(() => document.activeElement.textContent), '타이밍 검증')
  await bounds(page, 'timing')
  await snapshot(page, 'after-timing-850')
  await button(page, '실험으로 돌아가기').click()
  assert.equal(await time(page), 3)
  assert.equal(
    await page.evaluate(() => document.activeElement.getAttribute('aria-label')),
    '다른 타이밍 검증',
  )
  await button(page, 'DB 내부').click()
  await snapshot(page, 'after-db-section-850')
  const priorHash = new URL(page.url()).hash
  await button(page, '설계 편집').click()
  const title = page.locator('.app .title')
  assert.equal(await title.evaluate((el) => el === document.activeElement), true)
  await bounds(page, 'editor')
  await button(page, '구조도').click()
  await snapshot(page, 'after-editor-850')
  await button(page, '항구로').click()
  assert.equal(new URL(page.url()).hash, priorHash)
  assert.equal(await time(page), 3)
  assert.match(await readStatus(page), /결제 처리 2ms → 1ms/)
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), '설계 편집')

  for (const [width, height] of [
    [850, 600],
    [320, 568],
    [320, 688],
    [360, 740],
    [375, 667],
    [390, 844],
    [430, 932],
    [480, 800],
    [519, 800],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height })
    await bounds(page, 'harbor')
    await checkHarborControls(page)
  }
  await page.setViewportSize({ width: 850, height: 902 })
  await page.goto(entry + '#lab-collision')
  await page.locator('.lab .inspector').waitFor()
  await bounds(page, 'lab')
  await snapshot(page, 'after-lab-850')
  await button(page, '조건 설정').click()
  await page.getByRole('dialog').waitFor()
  await snapshot(page, 'after-settings-850')
  await page.keyboard.press('Escape')
  assert.equal(
    await page.evaluate(() => document.activeElement.closest('button')?.textContent.trim()),
    '조건 설정',
  )
  await page.setViewportSize({ width: 390, height: 844 })
  await bounds(page, 'lab')
  await button(page, '조건 설정').click()
  await snapshot(page, 'after-settings-390')
  await page.close()
  await context.close()

  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    offline: true,
    reducedMotion: 'reduce',
    isMobile: true,
    hasTouch: true,
  })
  const phone = await mobile.newPage()
  evidence(phone)
  await phone.goto(entry + '#collision')
  await phone.locator('.port-tag').first().waitFor()
  await bounds(phone, 'harbor')
  await button(phone, '대기 자리 1개 추가').tap()
  assert.equal(await time(phone), 3)
  assert.match(await readStatus(phone), /정산 거절 12건 → 0건/)
  await checkHarborControls(phone)
  await snapshot(phone, 'after-mobile-390')
  await button(phone, '더 보기').tap()
  await button(phone, '실험 열기').waitFor()
  await phone.keyboard.press('Escape')
  await button(phone, '실험 도구').tap()
  await button(phone, '타이밍 검증').waitFor()
  await phone.keyboard.press('Escape')
  await button(phone, '설계 편집').tap()
  await button(phone, '항구로').tap()
  assert.equal(await time(phone), 3)
  assert.match(await readStatus(phone), /정산 거절 12건 → 0건/)
  await button(phone, '전체 24건 보기').tap()
  await phone.getByRole('slider', { name: '재생 시각' }).focus()
  await phone.keyboard.press('End')
  assert.equal(await time(phone), 115)
  await button(phone, '1ms').tap()
  assert.equal(await time(phone), 114)
  assert.match(
    await readStatus(phone),
    /115ms는 새 조건의 재생 범위 밖입니다. 마지막 시각인 114ms를 표시합니다./,
  )
  await button(phone, '변경 전').tap()
  assert.equal(await time(phone), 115)
  await mobile.close()
  const smallest = await browser.newPage({
    viewport: { width: 320, height: 688 },
    offline: true,
    reducedMotion: 'reduce',
    isMobile: true,
    hasTouch: true,
  })
  evidence(smallest)
  await smallest.goto(entry + '#collision')
  await smallest.locator('.port-tag').first().waitFor()
  await checkHarborControls(smallest)
  await button(smallest, '대기 자리 1개 추가').tap()
  await checkHarborControls(smallest)
  await snapshot(smallest, 'after-mobile-320')
  await button(smallest, '변경 전').tap()
  assert.equal(await time(smallest), 3)
  await button(smallest, '더 보기').tap()
  await button(smallest, '실험 열기').waitFor()
  await smallest.close()

  const http = await browser.newContext()
  await http.route('http://127.0.0.1:10231/harbor.html', (route) =>
    route.fulfill({
      contentType: 'text/html',
      path: current,
    }),
  )
  await http.route('http://127.0.0.1:56174/orbit/paths', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<title>Paths route check</title>',
    }),
  )
  const live = await http.newPage()
  await live.goto('http://127.0.0.1:10231/harbor.html#collision')
  const link = live.getByRole('link', { name: '사건 목록 (새 탭)' })
  assert.equal(await link.getAttribute('href'), subject)
  await button(live, '대기 자리 1개 추가').click()
  const hash = new URL(live.url()).hash
  const popup = Promise.all([http.waitForEvent('page'), link.click()])
  const [paths] = await popup
  await paths.waitForURL(subject)
  assert.equal(new URL(live.url()).hash, hash)
  assert.equal(await time(live), 3)
  assert.match(await readStatus(live), /12건 → 0건/)
  await paths.close()
  await http.close()
  assert.deepEqual(errors, [])
  assert.deepEqual(requests, [])
  console.log(
    'PASS offline exports equal original, local 3ms comparison, history and focus, HTTP and file links, responsive screenshots',
  )
} finally {
  await writeFile(
    resolve(dir, 'design-checks.json'),
    JSON.stringify({ browser: browser.version(), records, errors, requests }, null, 2),
  )
  await browser.close()
}
