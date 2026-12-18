import { chromium } from 'playwright'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const url = pathToFileURL(resolve('dist/Orbit-Harbor.html')).href
try {
  console.log('Chrome', browser.version())
  for (const [width, height, deviceScaleFactor] of [
    [852, 915, 2],
    [1440, 900, 1],
  ]) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor, offline: true })
    const start = performance.now()
    await page.goto(url + '#collision')
    await page.waitForSelector('.port-tag')
    const ready = performance.now() - start
    await page.getByRole('button', { name: '처음부터 재생' }).click()
    const actual = await page.evaluate(async () => {
      const clock = document.querySelector('.port-timeline input')
      const canvas = document.querySelector('canvas')
      const samples = []
      const values = []
      let before = 0
      await new Promise((resolve) => {
        const frame = (t) => {
          if (before) samples.push(t - before)
          values.push(clock.valueAsNumber)
          before = t
          if (clock.valueAsNumber === clock.max * 1) return resolve()
          requestAnimationFrame(frame)
        }
        requestAnimationFrame(frame)
      })
      const duration = samples.reduce((a, b) => a + b, 0)
      samples.sort((a, b) => a - b)
      return {
        wallMs: Math.round(duration),
        frames: samples.length,
        changedValues: new Set(values).size,
        end: values.at(-1),
        rafFps: +((1000 * samples.length) / duration).toFixed(2),
        p95FrameMs: +samples[Math.floor(samples.length * 0.95)].toFixed(2),
        buffer: [canvas.width, canvas.height],
      }
    })
    console.log(
      JSON.stringify({ width, height, deviceScaleFactor, readyMs: Math.round(ready), ...actual }),
    )
    assert.equal(actual.end, 5)
    await page.close()
  }
} finally {
  await browser.close()
}
