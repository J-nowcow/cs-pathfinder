import { chromium } from 'playwright'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const p = await b.newPage({ viewport: { width: 1440, height: 900 }, offline: true })
const errors = [],
  results = []
p.setDefaultTimeout(7000)
p.on('pageerror', (e) => errors.push(e.message))
p.on('console', (m) => {
  if (['error', 'warning'].includes(m.type())) errors.push(m.text())
})
const el = (selector) => p.locator(selector)
const click = (name) => p.getByRole('button', { name, exact: true }).click()
const input = (name) => p.getByLabel(name, { exact: true })
const apply = async () => {
  await click('다시 계산')
  await el('dialog').waitFor({ state: 'hidden' })
  await el('.loading').waitFor({ state: 'hidden' })
}
const dir = '.qa/isolation'
await mkdir(dir, { recursive: true })
async function download(name) {
  const wait = p.waitForEvent('download')
  await click('내보내기')
  const path = dir + '/' + name + '.json'
  await (await wait).saveAs(path)
  const r = JSON.parse(
    execFileSync(process.execPath, ['dist/orbit-replay.mjs', path], { encoding: 'utf8' }),
  )
  const data = JSON.parse(await readFile(path, 'utf8'))
  results.push({ name, hashes: r.hashes, A: r.A.totals.done, B: r.B?.totals.done })
  return { ...data, result: r }
}
async function rename(id, value) {
  await el('[data-pin="' + id + '"]').click()
  await click('서비스 편집')
  await el('dialog input').fill(value)
  await click('저장')
}
try {
  await p.goto(pathToFileURL(resolve('dist/Orbit-Harbor.html')).href+'#editor')
  await rename('order', '내 주문 처리')
  await click('부하 실험')
  const base = await download('base')
  await click('B 만들기')
  await click('B 조건 확인')
  await apply()
  const same = await download('identical')
  assert.deepEqual(same.input.B, base.input.A)
  assert.equal(same.hashes.B, base.hashes.A)
  await click('이전 실험')
  await p.getByRole('button', { name: 'B 만들기' }).waitFor()
  await click('B 만들기')
  await rename('notify', '원격 발송')
  await click('B 조건 확인')
  await input('중단 대상').selectOption('notify')
  await input('중단 시작').fill('1430')
  await input('중단 종료').fill('3880')
  await input('원격 발송 대기 한도').fill('2')
  await input('일반 요청 요청 수').fill('16')
  await apply()
  const renamed = await download('renamed')
  assert.deepEqual(renamed.input.A, base.input.A)
  assert.equal(renamed.input.flows[0].count, 16)
  assert.equal(renamed.result.A.totals.done, 16)
  assert.equal(renamed.result.B.totals.done, 3)
  for (const label of [
    'B 원격 발송 중단 전 처리 110 ms',
    'B 원격 발송 중단 2,450 ms',
    'B 원격 발송 재개 후 처리 590 ms',
  ]) {
    await p.getByRole('button', { name: label, exact: true }).waitFor()
  }
  await p.screenshot({ path: dir + '/pause.png' })
  console.log('PASS accessible timeline separates active 110 + 590 ms and suspended 2450 ms')
  await click('조건 설정')
  await input('원격 발송 대기 한도').fill('0')
  await input('일반 요청 경유지').selectOption('db')
  await input('중단 종료').fill('5000')
  await click('취소')
  const cancelled = await download('cancelled')
  assert.deepEqual(cancelled.hashes, renamed.hashes)
  await click('조건 설정')
  await el('.config-tabs button').first().click()
  await input('일반 요청 경유지').selectOption('queue')
  await input('알림 서버 건당 시간').fill('800')
  await input('중단 대상').selectOption('order')
  await apply()
  const changedA = await download('changeA')
  assert.deepEqual(changedA.input.B, renamed.input.B)
  assert.equal(changedA.hashes.B, renamed.hashes.B)
  assert.notEqual(changedA.hashes.A, renamed.hashes.A)
  await click('조건 설정')
  await el('.config-tabs button').last().click()
  await input('일반 요청 도착지').selectOption('db')
  await input('중단 시작').fill('1500')
  await input('원격 발송 건당 시간').fill('850')
  await apply()
  const changedB = await download('changeB')
  assert.deepEqual(changedB.input.A, changedA.input.A)
  assert.equal(changedB.hashes.A, changedA.hashes.A)
  assert.notEqual(changedB.hashes.B, changedA.hashes.B)
  await click('B 설계 편집')
  await click('설계 코드')
  await el('textarea').fill('web -> order -> queue -> db\nweb -> db')
  await click('설계에 적용')
  await click('B 조건 확인')
  await input('중단 대상').selectOption('order')
  await apply()
  const changedGraph = await download('graphB')
  assert.deepEqual(changedGraph.input.A, changedA.input.A)
  assert.equal(changedGraph.hashes.A, changedA.hashes.A)
  assert.notEqual(changedGraph.hashes.B, changedB.hashes.B)
  assert.deepEqual(errors, [])
  console.log(
    'PASS isolated A/B settings, equal copy, rename (16/16 vs 3/16), cancellation, route, pause and topology',
  )
  await writeFile(
    dir + '/checks.json',
    JSON.stringify({ browser: b.version(), errors, results }, null, 2),
  )
} catch (e) {
  await p.screenshot({ path: dir + '/FAIL.png' })
  console.error(e, errors)
  process.exitCode = 1
} finally {
  await b.close()
}
