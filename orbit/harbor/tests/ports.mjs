import { chromium } from 'playwright'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { mkdir, readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const dir = process.argv[3] || '.qa/ports'
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const offline = pathToFileURL(resolve('dist/Orbit-Harbor.html')).href
const url = process.argv[2] || offline
const errors = []
const page = await browser.newPage({
  viewport: { width: 852, height: 915 },
  reducedMotion: 'reduce',
  offline: url === offline,
})
page.on('pageerror', (e) => errors.push(e.message))
page.on('request', (r) => {
  if (!r.url().startsWith(url) && !r.url().startsWith('blob:')) errors.push(r.url().slice(0, 80))
})
page.on('console', (m) => {
  if (['error', 'warning'].includes(m.type())) errors.push(m.text().slice(0, 300))
})
page.setDefaultTimeout(12500)
const $ = (q) => page.locator(q)
const click = (name) => page.getByRole('button', { name, exact: true }).click()
const canvas = '.seaport canvas[data-piers]'
const snap = async (n) => {
  await page.waitForTimeout(265)
  await page.screenshot({ path: dir + '/' + n + '.png' })
}
const state = () => page.evaluate(() => JSON.parse(localStorage.getItem('orbit.lab.editor.v1')))
async function selection(q) {
  await page.getByRole('combobox', { name: '시작', exact: true }).selectOption(q[0])
  await page.getByRole('combobox', { name: '도착', exact: true }).selectOption(q[1])
  await click('요청 보내기')
}
async function load(project) {
  const start = performance.now()
  await $('input[type=file]').setInputFiles({
    name: 'ports.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(project)),
  })
  await $(
    canvas + '[data-piers="' + project.nodes.length + '"][data-rails="' + project.edges.length + '"]',
  ).waitFor()
  await page.waitForFunction(
    (name) => JSON.parse(localStorage.getItem('orbit.lab.editor.v1') ?? 'null')?.title === name,
    project.title,
  )
  assert.deepEqual(await state(), project)
  console.log(
    'PASS generated',
    project.nodes.length,
    'piers and',
    project.edges.length,
    'rails in',
    Math.round(performance.now() - start),
    'ms',
  )
  await click('안내 닫기')
}
const types = ['web', 'api', 'queue', 'worker', 'db', 'external', 'cache']
const make = (n) => ({
  title: '테스트 ' + n,
  version: 1,
  nodes: Array.from({ length: n }, (_, i) => ({
    id: 's' + i,
    type: types[i % 7],
    name: '서비스 ' + (i + 1),
  })),
  edges: [],
})
try {
  await page.goto(url + '#editor')
  await $(canvas).waitFor()
  assert.equal(await state(), null)
  const small = make(7)
  small.edges = [
    [0, 1],
    [1, 2],
    [2, 3],
    [1, 4],
    [1, 0],
    [2, 1],
    [3, 5],
    [5, 2],
    [4, 4],
  ].map(([a, b]) => ({ from: 's' + a, to: 's' + b }))
  await load(small)
  await snap('Seven')
  assert.equal(await $('.pin:visible').count(), 7)
  await selection(['s1', 's0'])
  await $(canvas + '[data-capsules="1"]').waitFor()
  await snap('Reverse')
  await page.keyboard.press('Escape')
  await selection(['s0', 's6'])
  await $('.status').waitFor()
  await page.keyboard.press('Escape')
  await $('[data-pin=s1]').click()
  await click('연결 살펴보기')
  await $(canvas + '[data-piers="4"][data-rails="5"]').waitFor()
  await page.keyboard.press('Escape')
  await $(canvas + '[data-piers="7"][data-rails="9"]').waitFor()
  await $(canvas).focus()
  const frame = await $('[data-pin=s1]').boundingBox()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowLeft')
  assert.notDeepEqual(await $('[data-pin=s1]').boundingBox(), frame)
  await page.keyboard.press('Home')
  await click('마을')
  await page.reload()
  await $('.town:not(.seaport) .pin:visible').first().waitFor()
  assert.deepEqual(await state(), small)
  await click('구조도')
  await page.reload()
  await $('.diagram').waitFor()
  assert.equal(await $('[data-link]').count(), 9)
  await click('항구')
  await $(canvas).waitFor()
  await page.reload()
  await $(canvas).waitFor()
  await page.evaluate(() => {
    const gl = document.querySelector('.seaport canvas').getContext('webgl2')
    gl.getExtension('WEBGL_lose_context').loseContext()
  })
  await $('.diagram').waitFor()
  await click('항구')
  await $(canvas).waitFor()
  assert.deepEqual(await state(), small)
  console.log(
    'PASS reverse, isolated, directed cycle, self-loop, inspection, keyboard, persisted modes, context recovery',
  )
  await page.setViewportSize({ width: 1440, height: 900 })
  const large = make(40)
  for (const step of [1, 3, 9])
    for (let i = 0; i < 40 && large.edges.length < 100; i++)
      large.edges.push({ from: 's' + i, to: 's' + ((i + step) % 40) })
  await load(large)
  await snap('Max')
  await selection(['s0', 's9'])
  await $(canvas + '[data-capsules="1"]').waitFor()
  await page.keyboard.press('Escape')
  await click('구조도')
  assert.equal(await $('[data-link]').count(), 100)
  await click('항구')
  await $(canvas + '[data-piers="40"][data-rails="100"]').waitFor()
  const saved = page.waitForEvent('download')
  await click('내보내기')
  const raw = await readFile(await (await saved).path(), 'utf8')
  assert.deepEqual(JSON.parse(raw), large)
  await page.reload()
  await $(canvas + '[data-piers="40"][data-rails="100"]').waitFor()
  await page.setViewportSize({ width: 768, height: 600 })
  await snap('MaxSplit')
  await click('항구로')
  await page.waitForSelector('.port-tag')
  await click('설계 편집')
  await $(canvas + '[data-piers="40"][data-rails="100"]').waitFor()
  assert.deepEqual(await state(), large)
  await click('부하 실험')
  await $('.lab').waitFor()
  await $('.lab canvas[data-rails="100"]').waitFor()
  await snap('MaxLab')
  assert.deepEqual(await state(), large)
  assert.deepEqual(errors, [])
  console.log('PASS 40 nodes / 100 edges, exact project export, restore, split, hub and load experiment')
} finally {
  if (errors.length) console.error(errors)
  await browser.close()
}
