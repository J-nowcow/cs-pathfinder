import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readFile, mkdir } from 'node:fs/promises'
const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const url = pathToFileURL(resolve('dist/Orbit-Harbor.html')).href
const errors = []
try {
  await mkdir('.qa', { recursive: true })
  for (const deviceScaleFactor of [1, 2]) {
    const p = await b.newPage({ deviceScaleFactor, reducedMotion: 'reduce', offline: true })
    p.setDefaultTimeout(6500)
    p.on('pageerror', (e) => errors.push(e))
    p.on('console', (m) => {
      if (['error', 'warning'].includes(m.type())) errors.push(m.text())
    })
    await p.goto(url + '#collision/2/1/A/8/1/1')
    const el = (q) => p.locator(q)
    const input = el('.port-timeline input')
    await el('.port-tag').first().waitFor()
    for (const [width, height] of [
      [852, 915],
      [1440, 900],
      [768, 620],
    ]) {
      await p.setViewportSize({ width, height })
      for (const i of [5, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]) {
        const x = await el('.port-track span').nth(i).boundingBox()
        const old = await input.boundingBox()
        await p.mouse.move(x.x + x.width / 2, x.y + x.height / 2)
        await p.mouse.down()
        await p.waitForTimeout(120)
        assert.deepEqual(await input.boundingBox(), old)
        await p.mouse.up()
        const rect = await input.boundingBox()
        assert.deepEqual(rect, old)
        const target = i * 10 + 3
        assert.equal(await input.inputValue(), String(target))
        assert.equal(p.url().split('#')[1], 'collision/2/1/A/' + target + '/1/1')
        assert.equal(await el('.results .ruler button').first().innerText(), String(i * 10))
        await el('.port-tag').filter({ hasText: '거절' }).waitFor()
        if (i !== 0 && i !== 5 && i !== 11) continue
        const wait = p.waitForEvent('download')
        await p.getByRole('button', { name: '더 보기', exact: true }).click()
        await p.getByRole('button', { name: '내보내기', exact: true }).click()
        const download = await wait
        const data = JSON.parse(await readFile(await download.path(), 'utf8'))
        assert.deepEqual(data.view, {
          time: target,
          side: 'A',
          id: 'F2-' + String(i + 1).padStart(4, '0'),
        })
      }
    }
    console.log('PASS exact pixel mark → absolute chart → hash → export, DPR', deviceScaleFactor)
    await p.evaluate(() => {
      const gl = document.querySelector('canvas').getContext('webgl2')
      const ext = gl.getExtension('WEBGL_lose_context')
      ext.loseContext()
      setTimeout(() => ext.restoreContext(), 450)
    })
    await el('.port-plan').waitFor()
    await el('.port-tag').first().waitFor()
    assert.equal(await input.inputValue(), '113')
    console.log('PASS WebGL loss and restoration, DPR', deviceScaleFactor)
    await p.close()
  }
  assert.deepEqual(errors, [])
} finally {
  await b.close()
}
