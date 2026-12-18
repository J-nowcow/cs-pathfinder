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
import { initialCursor, study, exportTrial } from '../src/harbor/model'
import { defaultTrial, evidence } from '../src/harbor/timing'

const cursor = initialCursor()
const experiment = study(cursor.k)
for (const side of ['A', 'B'] as const) {
  await writeFile(
    'examples/Harbor-' + side + '.orbit.json',
    await exportTrial(experiment, { ...cursor, side }),
  )
}
for (const [name, trial, flow, time] of [
  ['Deadline', defaultTrial, 1, 40],
  ['Parallel', { ...defaultTrial, design: 'two' }, 1, 40],
  ['Reversal', { ...defaultTrial, design: 'one', pay: 29 }, 0, 39],
] as const) {
  const view = { id: 'F' + (flow + 1) + '-0001', side: 'B' as const, time }
  await writeFile(
    'examples/Harbor-' + name + '.timing.json',
    JSON.stringify(await evidence(trial, view), null, 2) + '\n',
  )
}
