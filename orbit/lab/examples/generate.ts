import { writeFile } from 'node:fs/promises'
import { scenario, hand } from '../src/lab/examples'
import { execute, save } from '../src/lab/file'
for (const n of [0, 3, 4]) {
  const s = await execute(hand(n))
  const r = s.A.traces.find((r) => r.flow === 1) ?? s.A.traces.at(-1)!
  const v = r.visits.at(-1)!
  const time = Math.floor((v.enter + (v.start ?? v.end)) / 2)
  await writeFile('examples/' + ('Hand-' + n) + '.orbit.json', save(s, { id: r.id, time, side: 'A' }))
}
for (const n of ['Concert', 'collision', 'one-ms', 'order-103']) {
  const { input, view } = scenario(n)
  await writeFile('examples/' + n + '.orbit.json', save(await execute(input, view), view))
}
