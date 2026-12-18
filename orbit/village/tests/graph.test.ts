import test from 'node:test'
import assert from 'node:assert/strict'
import {
  directConnections,
  blank,
  example,
  keyOf,
  parseCode,
  printCode,
  Project,
  removeNode,
  route,
  validate,
} from '../src/model'
import { layout, dist, sample } from '../src/layout'
const code = (s: string) => parseCode(s, '테스트')
test('bookshop graph, code, JSON and shortest path round trip', () => {
  assert.deepEqual(route(example, 'web', 'notify'), ['web', 'order', 'queue', 'notify'])
  assert.deepEqual(route(example, 'db', 'notify'), [])
  assert.deepEqual(parseCode(printCode(example), example.title), example)
  assert.deepEqual(validate(JSON.parse(JSON.stringify(example))), example)
  assert.deepEqual(parseCode(printCode(blank), blank.title), blank)
})
test('quoted names with escapes, isolated service and independent duplicate types', () => {
  const p = code('A: web "맡긴 \\"책\\""\nB: web "새 웹"\nC: db\nA → B')
  assert.equal(p.nodes.length, 3)
  assert.equal(p.nodes[0].name, '맡긴 "책"')
  assert.deepEqual(code(printCode(p)), p)
  assert.deepEqual(route(p, 'A', 'C'), [])
})
test('cyclic graph, reversed pair, self loop, removal and rejoin', () => {
  const p = code('A -> B -> C -> A\nB -> A\nC -> C')
  assert.deepEqual(route(p, 'A', 'C'), ['A', 'B', 'C'])
  assert.deepEqual(route(p, 'B', 'A'), ['B', 'A'])
  assert.deepEqual(route(p, 'C', 'C'), ['C'])
  const next = removeNode(p, 'B')
  assert.deepEqual(next.edges.map(keyOf), ['C>A', 'C>C'])
  assert.deepEqual(route(next, 'A', 'C'), [])
  assert.deepEqual(route(next, 'B', 'B'), [])
  assert.deepEqual(route({ ...next, edges: [...next.edges, { from: 'A', to: 'C' }] }, 'A', 'C'), [
    'A',
    'C',
  ])
})
test('ties follow insertion order. A direct link always wins', () => {
  const p = code('A -> B\nA -> C\nB -> D\nC -> D')
  assert.deepEqual(route(p, 'A', 'D'), ['A', 'B', 'D'])
  assert.deepEqual(route({ ...p, edges: [...p.edges].reverse() }, 'A', 'D'), ['A', 'C', 'D'])
  assert.deepEqual(route({ ...p, edges: [...p.edges, { from: 'A', to: 'D' }] }, 'A', 'D'), ['A', 'D'])
})
test('invalid text fails at the relevant line without executing anything', () => {
  for (const s of [
    'graph LR',
    'alert(1)',
    'A --> B',
    'A -> B;',
    'A: fake',
    'A: db "웹" extra',
    'A: db "웹"',
    'web: api',
    'A ->',
    'A -> A -> A',
    'A: web "\\q"',
    'A -> B // bad',
  ]) {
    assert.throws(() => code('web: web "웹"\n' + s), /2행/)
  }
})
test('strict JSON schema rejects invalid names, IDs, references, version and excess fields', () => {
  for (const change of [
    { version: 2 },
    { title: ' ' },
    { title: '\u202e' },
    { title: 'a'.repeat(49) },
    { nodes: null },
    { nodes: [{}] },
    { edges: [{ from: 'web', to: 'missing' }] },
    { edges: [...example.edges, example.edges[0]] },
    { nodes: [...example.nodes, example.nodes[0]] },
    { nodes: [{ id: 'x', name: 'n', type: '__proto__' }] },
    { extra: true },
  ]) {
    assert.throws(() => validate({ ...example, ...change }))
  }
  assert.throws(() => code(Array.from({ length: 41 }, (_, i) => 'v' + i + ': api').join('\n')), /41행/)
})
function geometry(p: Project) {
  for (const diagram of [true, false]) {
    const { places, roads, rx, ry } = layout(p, diagram)
    assert.equal(places.size, p.nodes.length)
    assert.deepEqual(roads.map(keyOf), p.edges.map(keyOf))
    for (const a of places.values())
      for (const b of places.values()) if (a !== b) assert.ok(dist(a, b) > 5)
    for (const road of roads) {
      const a = places.get(road.from)!,
        b = places.get(road.to)!
      assert.ok(dist(sample(road.path, 0), a) < 0.0001)
      assert.ok(dist(sample(road.path, 1), b) < 0.0001)
      for (const v of road.path) {
        assert.ok(Math.hypot(v.x / rx, v.y / ry) < 0.996)
        for (const q of places.values())
          if (q !== a && q !== b) assert.ok(dist(v, q) > 2.24, keyOf(road) + ' through another building')
      }
      if (a === b) assert.ok(dist(sample(road.path, 0.5), a) > 3)
      const other = roads.find((e) => e.from === road.to && e.to === road.from)
      if (other && other !== road)
        assert.ok(dist(sample(other.path, 0.5), sample(road.path, 0.5)) > 0.67, 'reverse lanes overlap')
    }
  }
}
test('one road per direction, obstacle clearance and enough land', () => {
  for (const p of [
    blank,
    example,
    code('A -> B -> C -> A'),
    code('A -> B -> D\nA -> C -> D'),
    code('A -> B -> A\nA -> A'),
    code('__proto__ -> constructor -> toString'),
    code('A -> B -> C -> D -> E -> F -> G -> H -> I -> A\nA -> I\nD -> A\nH -> H'),
  ])
    geometry(p)
})
test('40 repeated types spread out on a folded layout', () => {
  const p = code(Array.from({ length: 40 }, (_, i) => 'n' + i).join(' -> '))
  geometry(p)
  assert.equal(route(p, 'n0', 'n39').length, 40)
})
test('inspection uses only edges incident to the chosen node and leaves the full project untouched', () => {
  const p = code('A -> B -> C -> A\nA -> C\nB -> A\nB -> B\nC -> D')
  const snapshot = structuredClone(p)
  const details = directConnections(p, 'B')!
  assert.deepEqual(
    details.view.nodes.map((n) => n.id),
    ['A', 'B', 'C'],
  )
  assert.deepEqual(details.view.edges.map(keyOf), ['A>B', 'B>C', 'B>A', 'B>B'])
  assert.deepEqual(details.incoming.map(keyOf), ['A>B'])
  assert.deepEqual(details.outgoing.map(keyOf), ['B>C', 'B>A'])
  assert.equal(details.loop, p.edges[5])
  for (const edge of details.view.edges) assert.ok(p.edges.includes(edge))
  geometry(details.view)
  assert.deepEqual(p, snapshot)
  assert.deepEqual(route(p, 'B', 'D'), ['B', 'C', 'D'])
  assert.equal(directConnections(p, 'missing'), undefined)
})
test('an isolated node remains visible without introducing any connection', () => {
  const p = code('D: cache "저장소"\nA -> B')
  const { view, incoming, outgoing, loop } = directConnections(p, 'D')!
  assert.deepEqual(view.nodes, [p.nodes[0]])
  assert.deepEqual([view.edges, incoming, outgoing, loop], [[], [], [], undefined])
  geometry(view)
})
