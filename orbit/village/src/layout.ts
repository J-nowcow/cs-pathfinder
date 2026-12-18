import dagre from '@dagrejs/dagre'
import type { Project, Edge } from './model'
import { keyOf } from './model'
export type Point = { x: number; y: number }
export type Locations = Map<string, Point>
export type Road = Edge & { path: Point[] }
export const pt = (x: number, y: number) => ({ x, y })
export const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
export function bounds(points: Point[]) {
  const x = points.map((a) => a.x),
    y = points.map((a) => a.y)
  const l = Math.min(...x),
    r = Math.max(...x),
    b = Math.min(...y),
    t = Math.max(...y)
  return { x: (l + r) / 2, y: (t + b) / 2, w: r - l, h: t - b }
}
function ranked(p: Project) {
  const g = new dagre.graphlib.Graph()
    .setGraph({ rankdir: 'LR', ranksep: 80, nodesep: 65, edgesep: 36 })
    .setDefaultEdgeLabel(() => ({}))
  // Prefix every user key. Graphlib internally indexes nodes by object property.
  p.nodes.forEach((n) => g.setNode('v:' + n.id, { width: 180, height: 74 }))
  p.edges.forEach(({ from, to }) => {
    if (from !== to) g.setEdge('v:' + from, 'v:' + to)
  })
  dagre.layout(g)
  const ranks = new Map<number, string[]>()
  for (const { id } of p.nodes) {
    const { x } = g.node('v:' + id)
    ranks.set(x, [...(ranks.get(x) ?? []), id])
  }
  return [...ranks]
    .sort((a, b) => a[0] - b[0])
    .map(([, ids]) => ids.sort((a, b) => g.node('v:' + a).y - g.node('v:' + b).y))
}
// Spread shallow trees like avenues. Leave taller or converging graphs on ranked streets.
function fan(p: Project, cols: string[][]): Locations | undefined {
  if (cols[0].length !== 1 || p.nodes.length > 12 || p.edges.length !== p.nodes.length - 1) return
  const places: Locations = new Map([[cols[0][0], pt(0, 0)]])
  for (const col of cols)
    for (const id of col) {
      const a = places.get(id)
      if (!a) return
      const children = cols.flat().filter((t) => p.edges.some((e) => e.from === id && e.to === t))
      for (const [i, target] of children.entries()) {
        const count = children.length
        const angle =
          ((count === 1
            ? a.y > 2
              ? -21
              : a.y < -2
                ? 18
                : -16
            : count === 2
              ? -36 + 107 * i
              : -64 + (128 * i) / (count - 1)) *
            Math.PI) /
          180
        const length = count === 1 ? 6.94 : count === 2 ? 7.1 : Math.max(8, 3.3 * count)
        const b = pt(a.x + length * Math.cos(angle), a.y + length * Math.sin(angle))
        if (places.has(target) || [...places.values()].some((q) => dist(q, b) < 5.9)) return
        places.set(target, b)
      }
    }
  const { w, h } = bounds([...places.values()])
  if (w > Math.max(16, 2 * h + 4) || h > 16) return
  for (const v of places.values()) v.y *= v.y < -3 ? 1.25 : 1.5
  return places
}
function place(p: Project, diagram: boolean) {
  const cols = ranked(p),
    size = p.nodes.length
  const points: Locations = (!diagram && fan(p, cols)) || new Map()
  if (!points.size) {
    const rows = Math.max(...cols.map((c) => c.length))
    if (
      cols.length === 1 ||
      (cols.length > 5 && cols.length > rows * 2.4) ||
      (rows > 4 && rows > cols.length * 2.4)
    ) {
      const ids = cols.flat(),
        width = Math.ceil(Math.sqrt(size * (diagram ? 0.85 : 1.22)))
      for (const [i, id] of ids.entries()) {
        const row = Math.floor(i / width),
          j = i % width
        points.set(
          id,
          pt(
            (row % 2 ? width - 1 - j : j) * 7.35 + (diagram ? 0 : (row % 2) * 0.92),
            row * (diagram ? 7.35 : 10.3),
          ),
        )
      }
    } else {
      cols.forEach((col, i) =>
        col.forEach((id, j) =>
          points.set(
            id,
            pt(
              i * 7.35,
              (j - (col.length - 1) / 2) * (diagram ? 7.65 : 10.45) +
                (diagram ? 0 : Math.sin(i * 2) * 1.1),
            ),
          ),
        ),
      )
    }
  }
  const b = bounds([...points.values()])
  for (const a of points.values()) {
    a.x -= b.x
    a.y -= b.y
  }
  return points
}
function smooth(line: Point[]) {
  // Chaikin's corner cutting preserves endpoints, including a closed self-loop.
  for (let k = 0; k < 3; k++) {
    let out = [line[0]]
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1],
        b = line[i]
      out.push(
        pt(0.76 * a.x + 0.24 * b.x, 0.76 * a.y + 0.24 * b.y),
        pt(0.24 * a.x + 0.76 * b.x, 0.24 * a.y + 0.76 * b.y),
      )
    }
    out.push(line.at(-1)!)
    line = out
  }
  const path = [line[0]]
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1],
      b = line[i],
      n = Math.ceil(dist(a, b) / 0.21)
    for (let j = 1; j <= n; j++) path.push(pt(a.x + ((b.x - a.x) * j) / n, a.y + ((b.y - a.y) * j) / n))
  }
  return path
}
export function sample(path: Point[], t: number) {
  const lengths = path.slice(1).map((b, i) => dist(b, path[i]))
  let d = lengths.reduce((a, b) => a + b, 0) * Math.min(1, Math.max(0, t))
  for (let i = 0; i < lengths.length; i++) {
    if (d <= lengths[i] || i === lengths.length - 1) {
      const a = path[i],
        b = path[i + 1],
        r = d / lengths[i]
      return pt(a.x + (b.x - a.x) * r, a.y + (b.y - a.y) * r)
    }
    d -= lengths[i]
  }
  return path[0]
}
function paths(p: Project, places: Locations, diagram: boolean) {
  const roads = new Map<string, Road>()
  const used = new Map<string, number>()
  const cell = (v: Point) => Math.round(v.x * 1.5) + ',' + Math.round(v.y * 1.5)
  const links = p.edges
    .map((e) => ({ ...e, a: places.get(e.from)!, b: places.get(e.to)! }))
    .sort((a, b) => dist(a.a, a.b) - dist(b.a, b.b))
  for (const { from, to, a, b } of links) {
    const reverse = links.some((e) => e.from === to && e.to === from)
    const avoid = [...places.values()].filter((v) => v !== a && v !== b)
    let path: Point[] = [],
      score = Infinity
    function consider(line: Point[], cost: number) {
      const curve = smooth(line)
      for (const v of curve) {
        for (const q of avoid) {
          const gap = dist(v, q)
          if (gap < 2.8) cost += 500 * (2.8 - gap)
        }
        if (dist(v, a) > 1.45 && dist(v, b) > 1.45) cost += (used.get(cell(v)) ?? 0) * 0.42
      }
      if (cost < score) {
        score = cost
        path = curve
      }
    }
    if (a === b) {
      for (const r of [0, Math.PI, Math.PI / 2, -Math.PI / 2]) {
        const f = (x: number, y: number) =>
          pt(a.x + x * Math.cos(r) - y * Math.sin(r), a.y + x * Math.sin(r) + y * Math.cos(r))
        consider([a, f(2.5, -1.5), f(2, -4.5), f(-2, -4.5), f(-2.5, -1.5), a], 0)
      }
    } else {
      const dx = b.x - a.x,
        dy = b.y - a.y,
        l = dist(a, b)
      const f = (t: number, d: number) => pt(a.x + t * dx - (dy / l) * d, a.y + t * dy + (dx / l) * d)
      const bend = diagram ? 0 : Math.sign(dy || 1) * Math.min(1.05, Math.abs(dy) * 0.35)
      if (!diagram && !reverse && dy > Math.abs(dx) * 1.68)
        consider([a, pt(a.x, a.y + dy * 0.51), pt(a.x + dx * 0.12, a.y + dy * 0.65), b], 0)
      for (const off of reverse
        ? [1.45, 2.55, 3.8, 5.3, 7, 9, -3.8, -5.3]
        : [0, 1.55, -1.55, 3.3, -3.3, 4.8, -4.8, 6.8, -6.8, 9, -9]) {
        consider(
          [a, f(0.31, off - bend * 0.79), f(0.69, off + bend * 0.79), b],
          Math.abs(off) + (reverse && off < 0 ? 12 : 0),
        )
        if (score <= 0.05) break
      }
      if (score > 50) {
        // Visibility graph over clearance circles handles streets with multiple obstacles.
        const points = [
          a,
          b,
          ...avoid.flatMap((c) =>
            Array.from({ length: 10 }, (_, i) =>
              pt(c.x + 3.12 * Math.cos(i * 0.62832), c.y + 3.12 * Math.sin(i * 0.62832)),
            ),
          ),
        ]
        const d = points.map(() => Infinity),
          prev = points.map(() => -1),
          seen = new Set<number>()
        d[0] = 0
        while (true) {
          let k = -1
          for (let i = 0; i < points.length; i++)
            if (
              !seen.has(i) &&
              isFinite(d[i]) &&
              (k < 0 || d[i] + dist(points[i], b) < d[k] + dist(points[k], b))
            )
              k = i
          if (k < 0 || k === 1) break
          seen.add(k)
          const v = points[k]
          for (const [j, q] of points.entries()) {
            if (seen.has(j)) continue
            const len = dist(v, q)
            if (d[k] + len >= d[j] || !len) continue
            const ux = (q.x - v.x) / len,
              uy = (q.y - v.y) / len
            if (
              avoid.some((o) => {
                const t = Math.min(len, Math.max(0, (o.x - v.x) * ux + (o.y - v.y) * uy))
                return (v.x + t * ux - o.x) ** 2 + (v.y + t * uy - o.y) ** 2 < 2.92 ** 2
              })
            )
              continue
            let cost = d[k] + len
            for (let u = 0.25; u < len; u += 0.44) {
              const pos = pt(v.x + u * ux, v.y + u * uy)
              if (used.has(cell(pos)) && dist(pos, a) > 1.61 && dist(pos, b) > 1.61) cost += 1.2
            }
            if (cost < d[j]) {
              d[j] = cost
              prev[j] = k
            }
          }
        }
        if (prev[1] >= 0) {
          const line = []
          for (let j = 1; j >= 0; j = prev[j]) line.unshift(points[j])
          consider(
            line.flatMap((q) => [q, q]),
            0,
          )
        }
      }
    }
    for (const v of path) used.set(cell(v), 1)
    roads.set(keyOf({ from, to }), { from, to, path })
  }
  return p.edges.map((e) => roads.get(keyOf(e))!)
}
export function layout(p: Project, diagram = false) {
  if (!p.nodes.length) return { places: new Map<string, Point>(), roads: [] as Road[], rx: 8, ry: 7 }
  const places = place(p, diagram)
  const roads = paths(p, places, diagram)
  const all = [...places.values()]
  const dim = bounds(all),
    rx = Math.max(6.6, dim.w / 2 + 2.94),
    ry = Math.max(7.32, dim.h / 2 + 3.84)
  let scale = 1
  for (const [vs, pad] of [
    [all, 2.48],
    [roads.flatMap((e) => e.path), 0.93],
  ] as const) {
    for (const a of vs)
      for (let i = 0; i < 12; i++)
        scale = Math.max(
          scale,
          Math.hypot((a.x + Math.cos(i * 0.524) * pad) / rx, (a.y + Math.sin(i * 0.524) * pad) / ry),
        )
  }
  return { places, roads, rx: rx * scale, ry: ry * scale }
}
export type Plan = ReturnType<typeof layout>
