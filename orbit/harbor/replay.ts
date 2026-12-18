import { timingCommand, timingReplay } from './src/harbor/cli'
import {format as timingFormat} from './src/harbor/timing'
import { sweep } from './src/lab/sweep'
import { snapshot, indexRun } from './src/lab/index'
import { suite } from './src/lab/suite'
import { stat, readFile } from 'node:fs/promises'
import { execute, parse, save, restore } from './src/lab/file'
import { check, maxBytes, integer } from './src/lab/spec'
const [file, mode, id, ...extra] = process.argv.slice(2)
if (file === '--help' || file === '-h') {
  console.log(`Orbit Lab · orbit-lab/1 · Node.js 22
Usage: node orbit-replay.mjs FILE [OPTION]

  node orbit-replay.mjs Concert.orbit.json                     Verify input and both results
  node orbit-replay.mjs Concert.orbit.json --trace F2-0001     Compare one request
  node orbit-replay.mjs Concert.orbit.json --at 3330           Inspect both designs at 3330 ms
  node orbit-replay.mjs Concert.orbit.json --json              Print all traces
  node orbit-replay.mjs collision.orbit.json --scan B pay 1 5  Sweep service pay on B, inclusive integer ms
  node orbit-replay.mjs conformance-v1.json --suite            Compare independent expectations
  node orbit-replay.mjs input.json --create > new.orbit.json  Compute a new file from raw input

  node orbit-replay.mjs --grid [--points]                     Check 21 × 21 cells for 3 designs and 2 deadlines
  node orbit-replay.mjs --timing queue 20 30 1 > t.json       one|queue|two, pay ticks, arrival ticks, deadline (1 or 100 ms)
  node orbit-replay.mjs t.json --at 40                        Timing files only: 10 ticks per millisecond
  node orbit-replay.mjs t.json --trace F2-0001                All timing file times are integer 0.1 ms ticks

Exit codes: 0 success, 1 invalid input or mismatch, 2 usage error.
SHA-256 compares replays. It does not authenticate a file.`)
 } else if(file==='--grid'||file==='--timing'){
 try { console.log(JSON.stringify(await timingCommand(process.argv.slice(2)),null,2)) }
 catch(e){console.error((e as Error).message);process.exitCode=1}
} else if (
  !file ||
  ![undefined, '--json', '--trace', '--at', '--scan', '--create', '--suite'].includes(mode) ||
  (mode === '--scan'
    ? extra.length !== 3
    : (mode === '--trace' || mode === '--at') !== !!id || extra.length)
) {
  console.error(
    'Usage: node orbit-replay.mjs FILE [--json | --trace ID | --at MS | --scan A|B SERVICE LOW HIGH | --create | --suite]',
  )
  process.exitCode = 2
} else
  try {
    const info = await stat(file)
    check(info.isFile() && info.size <= maxBytes, 'Expected a regular file ≤ 2 MB.')
    const raw = new TextDecoder('utf-8', { fatal: true }).decode(await readFile(file))
    if (mode === '--suite') console.log(JSON.stringify(suite(parse(raw)), null, 2))
    else if (mode === '--create') {
      const s = await execute(parse(raw))
      process.stdout.write(save(s, s.view))
    } else if(parse(raw)?.format===timingFormat) console.log(JSON.stringify(await timingReplay(raw,mode,id),null,2))
    else {
      const s = await restore(raw)
      const index = s.rows.findIndex((r) => r.id === (mode === '--at' ? s.view.id : id))
      if (mode === '--trace') check(index >= 0, '해당 요청 ID가 없어요.')
      if (mode === '--at') {
        check(/^\d+$/.test(id), '시각은 정수 ms로 입력하세요.')
        integer(+id, 0, Math.max(s.A.end, s.B?.end ?? 0), '재생 시각(ms)')
      }
      function result(k: 'A' | 'B') {
        const r = s[k]
        if (!r) return null
        if (mode === '--at') {
          const indexRunAtTime = indexRun(r, s.input[k]!, s.input.transit)
          const f = snapshot(indexRunAtTime, +id, r.traces[index])
          return { time: +id, id: s.view.id, ...f, pools: Object.fromEntries(f.pools) }
        }
        if (mode === '--json') return r
        if (mode === '--trace') return r.traces[index]
        return { totals: r.totals, flows: r.flows, end: r.end }
      }
      if (mode === '--scan') {
        check(
          (id === 'A' || id === 'B') && /^\d+$/.test(extra[1]) && /^\d+$/.test(extra[2]),
          '--scan A|B SERVICE LOW HIGH',
        )
        const range = { side: id as 'A' | 'B', id: extra[0], low: +extra[1], high: +extra[2] }
        console.log(JSON.stringify({ verified: true, range, ...sweep(s.input, range) }, null, 2))
      } else
        console.log(
          JSON.stringify({ verified: true, hashes: s.hashes, A: result('A'), B: result('B') }, null, 2),
        )
    }
  } catch (e) {
    console.error((e as Error).message)
    process.exitCode = 1
  }
