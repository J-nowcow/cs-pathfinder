import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
const cli = (expected, ...args) => {
  const result = spawnSync(process.execPath, ['dist/orbit-replay.mjs', ...args], { encoding: 'utf8' })
  assert.equal(result.status, expected, result.stderr)
  return expected ? result.stderr : JSON.parse(result.stdout)
}
const concert = 'examples/Concert.orbit.json'
const f = cli(0, concert, '--at', '3330')
assert.deepEqual(
  [f.A.pools.sms.queue, f.A.active, f.B.pools.sms.queue, f.B.active],
  [13, 'sms', 15, 'otp'],
)
assert.equal(cli(0, concert, '--trace', 'F2-0001').A.visits[2].releasedBy, 'F1-0017')
assert.equal(cli(0, concert, '--json').A.traces.length, 22)
cli(2)
cli(2, concert, '--other')
cli(1, concert, '--at', '17521')
cli(1, concert, '--trace', 'F3-0001')
mkdirSync('.qa', { recursive: true })
const path = '.qa/cli-test.json'
function save(x) {
  writeFileSync(path, JSON.stringify(x))
}
save(cli(0, 'examples/one-ms.input.json', '--create'))
assert.equal(cli(0, path).B.totals.done, 6)
const original = JSON.parse(readFileSync(path))
original.hashes.B = 'invalid'
save(original)
cli(1, path)
save([])
cli(1, path, '--suite')
const suite = 'tests/conformance-v1.json'
assert.deepEqual(cli(0, suite, '--suite'), { verified: true, cases: 119, designs: 231, requests: 2652 })
const changed = JSON.parse(readFileSync(suite))
changed[0].expected.A.traces[0].visits[0].start = 1
save(changed)
assert.match(cli(1, path, '--suite'), /tie-expiry.A.traces\[0\].visits\[0\].start: expected 1, actual 0/)
console.log(
  'PASS bundled CLI, --at, --trace, --json, --create, --suite, first mismatch and exit codes 0/1/2',
)
const scan = cli(0, 'examples/collision.orbit.json', '--scan', 'B', 'pay', '1', '5')
assert.deepEqual(
  scan.samples.map((x) => x.stats.rejected),
  [0, 12, 0, 0, 0],
)
assert.deepEqual(scan.ranges, [[2, 2]])
cli(1, concert, '--scan', 'B', 'pay', '1', '5')
console.log('PASS exhaustive CLI scan and missing service rejection')
for (const flag of ['--help', '-h']) {
  const help = spawnSync(process.execPath, ['dist/orbit-replay.mjs', flag], { encoding: 'utf8' })
  assert.equal(help.status, 0)
  assert.match(help.stdout, /--trace[\s\S]*--at[\s\S]*--scan[\s\S]*--suite/)
}
console.log('PASS --help and -h')
