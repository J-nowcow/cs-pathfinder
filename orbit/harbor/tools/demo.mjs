// Record Chrome rendering the standalone app. Advance its display clock by a
// fixed frame interval so the frame rate is independent of PNG/JPEG encoding.
// The only graphic added for this recording is a pointer following the mouse.
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { once } from 'node:events'
import assert from 'node:assert/strict'

const dir = resolve(process.argv[2] || '.qa/film')
await mkdir(dir, { recursive: true })
const dry = process.argv.includes('--preview')
const fps = dry ? 5 : 30
const width = 1600,
  height = 1000
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-unsafe-swiftshader', '--disable-background-timer-throttling'],
})
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, offline: true })

const issues = [],
  chapters = []
page.on('pageerror', (e) => issues.push(e.message))
page.on('console', (m) => {
  if (['error', 'warning'].includes(m.type())) issues.push(m.text().slice(0, 290))
})
const encoder = dry
  ? null
  : spawn(
      'ffmpeg',
      [
        '-v',
        'error',
        '-y',
        '-f',
        'image2pipe',
        '-c:v',
        'mjpeg',
        '-framerate',
        String(fps),
        '-i',
        '-',
        '-vf',
        'scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p,fade=t=in:d=0.2',
        '-colorspace',
        'bt709',
        '-color_trc',
        'bt709',
        '-color_primaries',
        'bt709',
        '-an',
        '-c:v',
        'libx264',
        '-preset',
        'fast',
        '-crf',
        '16',
        '-movflags',
        '+faststart',
        '-metadata',
        'title=Orbit Harbor',
        '-metadata',
        'comment=Offline Chromium session. Recorded one frame at a time.',
        dir + '/Orbit-Harbor.mp4',
      ],
      { stdio: ['pipe', 'ignore', 'inherit'] },
    )
const exit = encoder ? once(encoder, 'exit') : null
let pointer = [width - 42, 54],
  frame = 0,
  last = 0
const el = (s) => page.locator(s)
const button = (name) => page.getByRole('button', { name, exact: true })
async function step() {
  const t = Math.round((++frame * 1000) / fps)
  await page.clock.runFor(t - last)
  last = t
  if (encoder) {
    const data = await page.screenshot({ type: 'jpeg', quality: 96 })
    if (!encoder.stdin.write(data)) await once(encoder.stdin, 'drain')
  }
}
async function hold(ms) {
  for (let i = 0; i < Math.round((fps * ms) / 1000); i++) await step()
}
async function locate(item) {
  const target = typeof item === 'string' ? button(item) : item
  const b = await target.boundingBox({ timeout: 2000 })
  assert(b, 'missing control ' + item)
  return [b.x + b.width / 2, b.y + b.height / 2]
}
async function travel(to, ms = 560) {
  const start = pointer
  const frames = Math.max(1, Math.round((fps * ms) / 1000))
  for (let i = 1; i <= frames; i++) {
    const f = 0.5 - 0.5 * Math.cos((i / frames) * Math.PI)
    pointer = to.map((value, j) => start[j] + (value - start[j]) * f)
    await page.mouse.move(...pointer)
    await step()
  }
}
async function click(control, ms = 490) {
  const target = await locate(control)
  await travel(target, ms)
  await page.mouse.down()
  await step()
  await page.mouse.up()
  await step()
}
async function chapter(name) {
  const stats = await page.evaluate(() => ({
    hash: location.hash,
    title: document.querySelector('h1,.app header .title')?.textContent,
    db: document.querySelector('[data-station="2"]')?.textContent,
    time: document.querySelector('.port-timeline input')?.value,
    edges: document.querySelectorAll('.edge').length,
  }))
  chapters.push({ name, seconds: last / 1000, ...stats })
  console.log(chapters.at(-1))
  assert.deepEqual(await page.evaluate(() => [innerWidth, innerHeight]), [width, height])
  await page.screenshot({
    path: dir + '/' + String(chapters.length).padStart(2, '0') + '-' + name + '.png',
  })
}
page.setDefaultTimeout(4500)
try {
  const start = new Date('2026-12-18T12:00:00Z')
  await page.clock.install({ time: start })
  await page.clock.pauseAt(new Date(start.getTime() + 2000))
  await page.goto(pathToFileURL(resolve('dist/Orbit-Harbor.html')).href + '#collision')
  for (let i = 0; i < 80 && !(await el('.port-tag').first().isVisible()); i++) {
    await page.clock.runFor(60)
    await new Promise((r) => setTimeout(r, 18))
  }
  assert(await el('.port-tag').first().isVisible())
  await page.evaluate(async () => {
    await document.fonts.ready
    const marker = document.createElement('div')
    marker.style.cssText =
      'position:fixed;z-index:99990;top:0;left:0;width:31px;height:32px;pointer-events:none;transform:translate(-120px,-120px);filter:drop-shadow(0px 1px 2px #0003)'
    marker.innerHTML =
      '<svg viewBox="0 0 31 32"><path fill="#162d37" stroke="white" stroke-width="1.5" d="M1 1L2 24L8 18L12.5 28L17 25.5L12.5 16L21 16Z"/></svg>'
    document.body.append(marker)
    document.addEventListener(
      'pointermove',
      (e) => {
        marker.style.transform = 'translate(' + e.clientX + 'px,' + e.clientY + 'px)'
      },
      true,
    )
    document.addEventListener(
      'pointerdown',
      () => {
        marker.firstChild.style.transform = 'scale(.83)'
        marker.firstChild.style.transformOrigin = 'top left'
      },
      true,
    )
    document.addEventListener(
      'pointerup',
      () => {
        marker.firstChild.style.transform = ''
      },
      true,
    )
  })
  await hold(1000)
  await chapter('collision')
  await click('처음부터 재생', 620)
  await travel([251, 918], 640)
  await hold(1310)
  await travel(await locate(el('.lane-error')), 850)
  await page.mouse.click(...pointer)
  await hold(720)
  await chapter('refusal')
  assert.equal(await el('.port-timeline input').inputValue(), '3')
  await click('대기 자리 1개 추가', 620)
  await hold(830)
  await chapter('wait')
  await click('재생', 300)
  await hold(1160)
  await chapter('released')
  await hold(985)
  await click('변경 전', 410)
  await click(el('.lane-error'), 650)
  await hold(390)
  await click('변경 후', 650)
  await hold(510)
  await click('다른 타이밍 검증', 410)
  await hold(820)
  await chapter('inside')
  assert.equal(await el('.port-timeline input').inputValue(), '30')
  await click('재생', 600)
  await travel(await locate('4ms 보기'), 980)
  await page.mouse.click(...pointer)
  await hold(1130)
  await chapter('deadline')
  assert.equal(await el('.port-timeline input').inputValue(), '40')
  await click('100ms', 740)
  await hold(1270)
  await chapter('relaxed')
  assert.equal(await el('.port-timeline input').inputValue(), '40')
  await click('1ms', 330)
  await hold(460)
  await click('3ms 보기', 510)
  await hold(880)
  assert.equal(await el('.port-timeline input').inputValue(), '30')
  assert.match(await el('[data-station="2"]').textContent(), /대기 1\/1/)
  await chapter('same-instant')
  await click('처리 2개', 540)
  await hold(980)
  assert.equal(await el('.port-timeline input').inputValue(), '30')
  assert.match(await el('[data-station="2"]').textContent(), /처리 2\/2/)
  await chapter('parallel')
  await travel([1196, 627], 540)
  await page.mouse.down()
  await travel([1094, 660], 960)
  await page.mouse.up()
  await hold(410)
  await chapter('turn')
  await click('설계 편집', 770)
  await hold(470)
  await chapter('editor')
  await click(el('[data-pin="web"]'), 680)
  await click('여기서 연결', 350)
  await click(el('[data-pin="queue"]'), 680)
  await hold(440)
  await chapter('link')
  assert.equal(await el('.edge').count(), 5)
  await click('요청 보내기', 550)
  await travel([1184, 663], 690)
  await page.mouse.down()
  await travel([1296, 716], 1270)
  await page.mouse.up()
  await chapter('voyage')
  await hold(1100)
  await travel([1507, 873], 490)
  await hold(790)
  await chapter('arrival')
  assert.match(await el('.status').innerText(), /도착/)
  assert.deepEqual(issues, [])
  await writeFile(
    dir + '/chapters.json',
    JSON.stringify(
      {
        offline: true,
        chrome: browser.version(),
        width,
        height,
        fps,
        duration: last / 1000,
        frames: frame,
        chapters,
        issues,
      },
      null,
      2,
    ),
  )
  console.log('PASS', frame, 'frames', last / 1000, 'seconds')
} finally {
  if (encoder) {
    encoder.stdin.end()
    const [code] = await exit
    console.log('encoder exit', code)
    if (code) process.exitCode = 1
  }
  if (issues.length) console.error(issues)
  await browser.close()
}
