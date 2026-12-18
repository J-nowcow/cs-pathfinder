import { chromium } from 'playwright'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
const dir = process.argv[3] || '.qa/plan'
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const url = process.argv[2] ?? pathToFileURL(resolve('dist/Orbit-Harbor.html')).href
const p = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  reducedMotion: 'reduce',
  offline: !process.argv[2],
})
p.setDefaultTimeout(6000)
const errors = []
p.on('pageerror', (e) => errors.push(e.message))
const capture = async (n) => {
  await p.mouse.move(5, 5)
  await p.waitForTimeout(190)
  await p.screenshot({ path: dir + '/' + n + '.png' })
}
const click = (name) => p.getByRole('button', { name, exact: true }).click()
const wait = (t) => p.locator('.port-plan').filter({ hasText: t }).waitFor()
try {
  await p.goto(url + '#collision')
  await p.locator('.port-tag').first().waitFor()
  await click('보기 설정')
  await click('경로도')
  await wait('거절')
  await capture('Plan')
  await p.setViewportSize({ width: 852, height: 915 })
  await click('대기 자리 1개 추가')
  await wait('대기 1 / 1')
  await capture('Siding')
  await click('다음 사건')
  await wait('대기 0 / 1')
  await capture('Berth')
  await p.locator('.plan-control').first().focus()
  await p.keyboard.press('Enter')
  await p.locator('dialog').waitFor()
  await p.keyboard.press('Escape')
  await click('보기 설정')
  await click('3D')
  await p.locator('.port-tag').first().waitFor()
  assert.equal(await p.locator('.port-timeline input').inputValue(), '4')
  await p.goto(url + '#timing/two/20/30/1/30')
  await p.locator('.port-tag').first().waitFor()
  await p.evaluate(() =>
    document
      .querySelector('canvas')
      .getContext('webgl2')
      .getExtension('WEBGL_lose_context')
      .loseContext(),
  )
  await wait('처리 2 / 2')
  await capture('Parallel')
  await click('3D 다시 보기')
  await p.locator('.port-tag').first().waitFor()
  assert.equal(await p.locator('.port-timeline input').inputValue(), '30')
  console.log(
    'PASS 3D → diagram, denied, waiting, release, keyboard detail, two slots, manual context recovery',
  )
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
