import { performance } from 'node:perf_hooks'
import { createHash } from 'node:crypto'
import { cpus } from 'node:os'
import { writeFile, mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { parseCode } from './src/model'
import { initial } from './src/lab/examples'
import { run } from './src/lab/engine'
import { indexRun, snapshot } from './src/lab/index'
import { execute, save } from './src/lab/file'

const x = initial(
  parseCode(Array.from({ length: 12 }, (_, i) => 's' + i).join(' -> '), '12단계 재생 검사'),
  's0',
  's11',
)
x.A.services.forEach((s, i) =>
  Object.assign(s, { slots: i === 11 ? 4 : 16, ms: i === 11 ? 60 : 10, limit: 5000 }),
)
Object.assign(x.flows[0], { count: 5000, interval: 2, deadline: 120000 })
x.B = structuredClone(x.A)
x.B.services[11].slots = 5
const t = () => performance.now()
const times: number[] = [],
  build: number[] = [],
  seeks: number[] = []
const measure = (a: number[]) => ({
  min: Math.min(...a),
  median: [...a].sort((a, b) => a - b)[Math.floor(a.length / 2)],
  max: Math.max(...a),
})
function benchmark(i: number) {
  let start = t()
  const r = run(x)
  const elapsed = t() - start
  assert.equal(r.A.totals.done, 5000)
  assert.equal(r.B!.totals.done, 5000)
  start = t()
  const a = indexRun(r.A, x.A, x.transit)
  const b = indexRun(r.B!, x.B!, x.transit)
  const indexing = t() - start
  start = t()
  for (let j = 0; j < 10000; j++) {
    const time = (j * 7919) % r.A.end
    const f = snapshot(j % 2 === 0 ? a : b, time, r.A.traces[j % 5000])
    assert.equal(
      f.done + f.failed + f.unreachable + f.waiting + f.working + f.moving,
      Math.min(5000, Math.floor(time / 2) + 1),
    )
  }
  const seeking = t() - start
  if (i > 0) {
    times.push(elapsed)
    build.push(indexing)
    seeks.push(seeking)
  }
}
for (let i = 0; i < 6; i++) benchmark(i)
const s = await execute(x)
const index = indexRun(s.A, x.A, x.transit)
const moments = Array.from({ length: 1024 }, (_, i) => Math.floor((i * s.A.end) / 1023))
const frame = (t: number) => {
  const f = snapshot(index, t, s.A.traces[1400])
  return JSON.stringify({ ...f, pools: [...f.pools] })
}
const forward = moments.map(frame),
  reverse = [...moments].reverse().map(frame).reverse()
assert.deepEqual(forward, reverse)
const hash = (frames: string[]) => createHash('sha256').update(frames.join('\n')).digest('hex')
await mkdir('.qa', { recursive: true })
await writeFile('.qa/bench.orbit.json', save(s, { side: 'A', time: 5500, id: s.rows[1400].id }))
console.log(
  JSON.stringify(
    {
      node: process.version,
      platform: process.platform,
      cpu: cpus()[0].model,
      warmup: 1,
      repeats: 5,
      requestsPerDesign: s.rows.length,
      visitsPerDesign: s.A.traces.reduce((n, r) => n + r.visits.length, 0),
      bothSimulationMs: measure(times),
      bothIndexMs: measure(build),
      tenThousandSeeksMs: measure(seeks),
      samples: moments.length,
      forwardHash: hash(forward),
      rewindHash: hash(reverse),
      resultHashes: s.hashes,
    },
    null,
    2,
  ),
)
