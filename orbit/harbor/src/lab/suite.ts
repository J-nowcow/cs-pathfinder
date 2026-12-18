import { run } from './engine'
import { check, fields, validateInput } from './spec'
function compare(actual: any, expected: any, path: string) {
  if (Array.isArray(expected)) {
    check(Array.isArray(actual), path + ': expected array')
    compare(actual.length, expected.length, path + '.length')
    expected.forEach((item, i) => compare(actual[i], item, path + '[' + i + ']'))
  } else if (expected && typeof expected === 'object') {
    check(actual && typeof actual === 'object' && !Array.isArray(actual), path + ': expected object')
    const entries = Object.entries(expected)
    check(entries.length, path + ': empty expectation')
    for (const [key, value] of entries) {
      const label = path + '.' + JSON.stringify(key).slice(1, -1).slice(0, 100)
      check(Object.hasOwn(actual, key), label + ': missing field')
      compare(actual[key], value, label)
    }
  } else if (actual !== expected) {
    const show = (x: unknown) =>
      x && typeof x === 'object' ? 'object' : JSON.stringify(x).slice(0, 100)
    throw Error(path + ': expected ' + show(expected) + ', actual ' + show(actual))
  }
}
export function suite(cases: unknown) {
  check(Array.isArray(cases) && cases.length > 0 && cases.length <= 500, 'Expected 1–500 cases.')
  let designs = 0,
    requests = 0,
    rows = 0
  for (const [i, c] of cases.entries()) {
    fields(c, ['name', 'input', 'expected'], 'case ' + i)
    check(
      typeof c.name === 'string' &&
        c.name.trim().length > 0 &&
        c.name.length <= 120 &&
        !/\p{C}/u.test(c.name),
      'Invalid case name at ' + i,
    )
    const label = 'case[' + i + '] ' + c.name
    fields(c.expected, ['A', 'B'], label + '.expected')
    rows += validateInput(c.input).length
    check(rows <= 30000, 'Suite exceeds 30,000 input rows.')
    const r = run(c.input)
    for (const k of ['A', 'B'] as const) {
      const result = r[k]
      if (result) {
        result.traces = result.traces.filter((t) => t.outcome !== 'omitted')
        designs++
        requests += result.traces.length
      }
      compare(result, c.expected[k], label + '.' + k)
    }
  }
  return { verified: true, cases: cases.length, designs, requests }
}
