import { chromium } from 'playwright'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const offline = pathToFileURL(resolve('dist/Orbit-Harbor.html')).href
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const p = await browser.newPage({
  viewport: { width: 852, height: 915 },
  deviceScaleFactor: 2,
  reducedMotion: 'reduce',
  offline: true,
})
p.setDefaultTimeout(6500)
const errors = []
p.on('pageerror', (e) => errors.push(e.message))
try {
  await p.goto(offline + '#timing/queue/29/30/1/39')
  const get = (s) => p.locator(s)
  const why = get('.verify-why')
  const input = get('.port-timeline input')
  await get('.port-tag').first().waitFor()
  assert.equal(await why.innerText(), '결제가 0.1ms 기다렸습니다.')
  await get('.flow1 .lane-work').click()
  await why.click()
  assert.equal(await input.inputValue(), '39')
  assert(p.url().endsWith('/39/0/0'))
  await p.goto(offline + '#timing/queue/29/40/1/50')
  await get('.flow1 .lane-error').waitFor()
  const btn = get('.flow1 .lane-work')
  await btn.click()
  assert.equal(await input.inputValue(), '49')
  await p.keyboard.press('Tab')
  await p.keyboard.press('Enter')
  assert.equal(await input.inputValue(), '50')
  await p.keyboard.press('Shift+Tab')
  await p.keyboard.press('Enter')
  assert.equal(await input.inputValue(), '49')
  console.log('PASS 0.1 ms wait, selected flow, pointer and keyboard on final 0.1 ms of work')
  await p.goto(offline + '#collision')
  await get('.lane-api').click()
  assert.equal(await input.inputValue(), '0')
  await get('.lane-move').click()
  assert.equal(await input.inputValue(), '2.5')
  await get('.lane-error').click()
  assert.equal(await input.inputValue(), '3')
  await get('.port-acts .port-primary').click()
  await get('.flow1 .lane-work').click()
  assert.equal(await input.inputValue(), '4')
  await get('.flow1 .lane-wait').click()
  assert.equal(await input.inputValue(), '3')
  const line = await get('.port-chart').boundingBox()
  await p.mouse.move(line.x + 0.29 * line.width, line.y + line.height * 0.45)
  await p.mouse.down()
  await p.mouse.move(line.x + 0.564 * line.width, line.y + line.height * 0.45, { steps: 6 })
  await p.mouse.up()
  assert(Math.abs(Number(await input.inputValue()) - 2.82) < 0.035)
  console.log('PASS both rows, API, travel, rejection, queue, DB, continuous scrub')
  await p.close()
  // Inspect all cells in the offline SVG fallback against a separate, closed-form
  // calculation for two unblocked, one-service DB jobs. No simulator imports here.
  const flat = await browser.newPage({
    viewport: { width: 852, height: 915 },
    offline: true,
    deviceScaleFactor: 2,
    reducedMotion: 'reduce',
  })
  await flat.addInitScript(() => {
    const raw = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (k, ...x) {
      return k === 'webgl2' ? null : raw.call(this, k, ...x)
    }
  })
  flat.on('pageerror', (e) => errors.push(e.message))
  for (const design of ['one', 'queue', 'two'])
    for (const strict of [true, false]) {
      const url = offline + '#timing/' + design + '/20/30/' + (strict ? 1 : 100) + '/30'
      await flat.goto(url)
      await flat.waitForFunction(
        (d) =>
          location.hash.includes('/' + d + '/') &&
          document
            .querySelector('.samples-grid button[aria-pressed=true]')
            ?.getAttribute('aria-label')
            .includes('결제 2ms · 정산 3ms'),
        design,
      )
      await flat.waitForTimeout(160)
      const result = await flat.evaluate(
        async ({ strict, design }) => {
          const $ = (s) => document.querySelector(s)
          const cells = Array.from(document.querySelectorAll('.samples-grid button'))
          let checks = 0,
            waiting = [0, 0],
            passed = 0
          for (let i = 0; i < cells.length; i++) {
            const pay = (i % 21) + 10,
              arrive = 40 - Math.floor(i / 21)
            cells[i].click()
            await Promise.resolve()
            if (cells[i].getAttribute('aria-pressed') !== 'true') throw Error('selection ' + i)
            const a = pay + 10,
              b = arrive
            const loser = a <= b ? 1 : 0,
              gap = Math.abs(a - b)
            const blocked = gap < 10 && design !== 'two'
            const delay = blocked && design === 'queue' ? 10 - gap : 0
            if (delay) waiting[loser]++
            const rejected = blocked && design === 'one'
            const timeout = delay > 0 && loser === 1 && strict
            const failed = timeout || rejected
            passed += Number(!failed)
            const state = $('.verify-why').innerText
            if (failed !== cells[i].classList.contains('bad')) throw Error('cell ' + i)
            if (failed && !state.includes(timeout ? '기한' : '거절')) throw Error('summary ' + state)
            if (
              !failed &&
              delay &&
              !state.includes((loser ? '정산이' : '결제가') + ' ' + delay / 10 + 'ms')
            )
              throw Error('wait ' + state)
            const full = Math.max(50, a + 10, b + 10, delay ? Math.min(a, b) + 20 : 0)
            const span = timeout ? Math.max(50, b + 10, a + 10) : full
            const chart = $('.port-chart').getBoundingClientRect()
            function rect(flow, kind, start, end) {
              const el = $('.flow' + flow + ' .lane-' + kind)
              if (!el && start === end) return
              if (!el) throw Error('missing segment ' + i + ' ' + flow + ' ' + kind)
              const r = el.getBoundingClientRect()
              const good =
                Math.abs(((r.x - chart.x) / chart.width) * span - start) < 0.05 &&
                Math.abs(((r.right - chart.x) / chart.width) * span - end) < 0.05
              if (!good)
                throw Error(
                  'geometry ' +
                    JSON.stringify({
                      design,
                      strict,
                      i,
                      flow,
                      kind,
                      start,
                      end,
                      span,
                      x: r.x,
                      width: r.width,
                      chart: chart.width,
                    }),
                )
              if (!el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)))
                throw Error('covered segment ' + i + ' ' + flow + ' ' + kind)
              checks++
            }
            rect(0, 'api', 0, pay)
            rect(0, 'move', pay, a)
            for (const flow of [0, 1]) {
              const at = flow ? b : a
              const d = flow === loser ? delay : 0
              rect(flow, 'wait', at, at + d)
              if (flow !== loser || !rejected)
                rect(flow, 'work', at + d, at + (timeout && flow === loser ? 10 : d + 10))
            }
          }
          return { count: cells.length, checks, waiting, passed }
        },
        { strict, design },
      )
      assert.equal(result.count, 441)
      console.log('PASS', design, strict ? '1ms' : '100ms', JSON.stringify(result))
    }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
