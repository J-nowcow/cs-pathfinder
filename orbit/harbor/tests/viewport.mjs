import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { writeFile, mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'

const entry = process.argv[2] || pathToFileURL(resolve('dist/Orbit-Harbor.html')).href
const dir = process.argv[3] || '.qa/viewport'
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const results = [],
  issues = [],
  errors = []
function measure({ graphics, mode }) {
  const bad = []
  const boxes = {}
  const width = innerWidth,
    height = innerHeight
  const candidates = [
    '.harbor',
    '.port-nav',
    '.port-world',
    '.port-panel',
    '.port-stage',
    '.port-dock',
    '.port-choices',
    '.port-acts',
    '.port-primary',
    '.verify-grid',
    '.verification',
    '.port-timeline',
    '.dispatch',
    '.port-chart',
    '.port-steps',
    '.port-rate',
    '.port-title',
    '.port-time',
    '.port-nav-right',
    '.verify-choice',
    '.port-options',
  ]
  for (const q of candidates) {
    const el = document.querySelector(q)
    if (!el) continue
    const r = el.getBoundingClientRect()
    boxes[q] = [r.x, r.y, r.width, r.height].map(Math.round)
    if (
      r.top < -0.5 ||
      r.left < -0.5 ||
      r.bottom > height + 0.5 ||
      r.right > width + 0.5 ||
      !r.width ||
      !r.height
    )
      bad.push(q + ' outside')
    // Native range thumb is 16px wide. Reserve 8px at each end so the
    // centre, rather than the outer edge, coincides with each endpoint.
    if (q === '.port-timeline') {
      const input = el.querySelector('input').getBoundingClientRect()
      if (
        Math.abs(r.left - input.left - 8) > 0.05 ||
        Math.abs(input.right - r.right - 8) > 0.05 ||
        input.left < document.querySelector('.port-time').getBoundingClientRect().right ||
        input.right > document.querySelector('.port-steps').getBoundingClientRect().left
      )
        bad.push('range collision')
    }
    if (el.scrollWidth > el.clientWidth + (q === '.port-timeline' ? 8 : 1) && q !== '.port-chart')
      bad.push(q + ' overflow-x ' + (el.scrollWidth - el.clientWidth))
    if (
      ['.harbor', '.port-stage', '.port-panel', '.verification'].includes(q) &&
      el.scrollHeight > el.clientHeight + 2
    )
      bad.push(q + ' overflow-y ' + (el.scrollHeight - el.clientHeight))
  }
  const controls = document.querySelectorAll(
    '.port-nav button,.port-dock button,.port-acts button,.port-choices button,.port-head button,.verify-choice button,.check-option button,.proof-link,.port-chart .ruler button,.lane-move,.lane-error,.lane-api,.lane-work,.lane-wait',
  )
  for (const button of controls) {
    const r = button.getBoundingClientRect()
    if (!r.width) continue
    if (!button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)))
      bad.push('blocked: ' + (button.ariaLabel || button.textContent))
  }
  if (graphics) {
    const world = document.querySelector('.port-world'),
      canvas = world.querySelector('canvas'),
      r = canvas.getBoundingClientRect()
    const camera = document.querySelector('.port-cam').getBoundingClientRect()
    const frame = world.getBoundingClientRect()
    if (
      r.width !== frame.width ||
      r.height !== frame.height ||
      !canvas.width ||
      !canvas.height ||
      Math.abs(canvas.width / canvas.height - r.width / r.height) > 0.022
    )
      bad.push('invalid canvas')
    if (!document.querySelector('.timing') && Math.abs(r.width - width) > 1)
      bad.push('world does not fill window')
    for (const pin of document.querySelectorAll('.port-tag')) {
      const b = pin.getBoundingClientRect()
      if (
        getComputedStyle(pin).visibility !== 'visible' ||
        !pin.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2))
      )
        bad.push('label ' + pin.textContent)
      if (
        b.right > camera.left &&
        b.bottom > camera.top &&
        b.top < camera.bottom &&
        b.left < camera.right
      )
        bad.push('camera collision')
    }
  }
  return { width, height, mode, dpr: devicePixelRatio, graphics, boxes, bad }
}
try {
  const modes = ['collision', 'queue', 'timing']
  for (const [graphics, dpr] of [
    [false, 1],
    [true, 1],
    [true, 2],
  ]) {
    const p = await browser.newPage({
      deviceScaleFactor: dpr,
      reducedMotion: 'reduce',
      offline: !process.argv[2],
    })
    p.setDefaultTimeout(8500)
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('console', (m) => {
      if (['error', 'warning'].includes(m.type())) errors.push(m.text().slice(0, 180))
    })
    if (!graphics)
      await p.addInitScript(() => {
        const orig = HTMLCanvasElement.prototype.getContext
        HTMLCanvasElement.prototype.getContext = function (k, ...args) {
          return k === 'webgl2' ? null : orig.call(this, k, ...args)
        }
      })
    await p.goto(entry + '#collision')
    await p.waitForSelector(graphics ? '.port-tag' : '.port-plan')
    await p.evaluate(() => document.fonts.ready)
    const widths = graphics
      ? [768, 820, 852, 900, 1024]
      : [
          320, 360, 374, 375, 376, 390, 480, 499, 500, 501, 580, 600, 640, 649, 650, 651, 719, 759, 760,
          761, 768, 820, 852, 900, 979, 980, 981, 982, 1024, 1190, 1280, 1366, 1440, 1487, 1728, 1920,
          2560, 3200,
        ]
    const heights = graphics
      ? [600, 720, 915]
      : [580, 600, 629, 630, 631, 680, 720, 739, 740, 741, 779, 780, 781, 900, 915, 1000, 1058]
    const sizes = widths.flatMap((w) => heights.map((h) => [w, h]))
    if (graphics)
      sizes.push(
        [1440, 900],
        [1487, 1058],
        [1280, 720],
        [1920, 680],
        [2560, 1080],
        [980, 780],
        [981, 780],
        [640, 680],
        [852, 915],
      )
    for (const mode of modes) {
      if (mode === 'queue') await p.getByRole('button', { name: '대기 자리 1개 추가' }).click()
      if (mode === 'timing') await p.getByRole('button', { name: '다른 타이밍 검증' }).click()
      for (const [width, height] of sizes) {
        await p.setViewportSize({ width, height })
        if (graphics)
          await p.evaluate(
            () =>
              new Promise((done) =>
                requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done))),
              ),
          )
        const sample = await p.evaluate(measure, { graphics, mode })
        results.push(sample)
        if (sample.bad.length) issues.push(sample)
        if (
          graphics &&
          ((width === 852 && height === 915) || (width === 1487 && height === 1058 && dpr === 1))
        )
          await p.screenshot({
            path: dir + '/' + mode + '-' + width + '-' + height + '@' + dpr + '.png',
          })
      }
      console.log({ graphics, dpr, mode, checks: sizes.length, totalIssues: issues.length })
    }
    await p.close()
  }
  // Chrome zoom changes CSS dimensions and effective DPR together. Repeat
  // at the rounded viewport/DPR pairs corresponding to a half-width Mac window.
  for (const zoom of [0.8, 1.25, 1.5]) {
    const p = await browser.newPage({
      viewport: { width: Math.round(852 / zoom), height: Math.round(915 / zoom) },
      deviceScaleFactor: 2 * zoom,
      reducedMotion: 'reduce',
      offline: !process.argv[2],
    })
    p.on('pageerror', (e) => errors.push(e.message))
    await p.goto(entry + '#collision')
    await p.waitForSelector('.port-tag')
    for (const mode of modes) {
      if (mode === 'queue') await p.getByRole('button', { name: '대기 자리 1개 추가' }).click()
      if (mode === 'timing') await p.getByRole('button', { name: '다른 타이밍 검증' }).click()
      await p.waitForTimeout(180)
      const sample = { ...(await p.evaluate(measure, { graphics: true, mode })), zoom }
      results.push(sample)
      if (sample.bad.length) issues.push(sample)
    }
    await p.close()
  }
} finally {
  await writeFile(
    dir + '/measurements.json',
    JSON.stringify({ browser: browser.version(), count: results.length, errors, issues, results }),
  )
  await browser.close()
}
console.log(
  'checked',
  results.length,
  'issues',
  issues.length,
  issues.slice(0, 2).map(({ width, height, mode, bad }) => ({ width, height, mode, bad })),
)
assert.equal(issues.length, 0)
assert.deepEqual(errors, [])
