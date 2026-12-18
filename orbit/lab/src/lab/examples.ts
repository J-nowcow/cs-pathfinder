import shared from '../../examples/Concert-Shared.json'
import split from '../../examples/Concert-Split.json'
import { validate, type Project } from '../model'
import { type Input, type Design, type Station } from './spec'
export const defaults = (id: string): Station => ({ id, slots: 4, ms: 120, limit: 500 })
export function design(project: Project, from: string, to: string): Design {
  return {
    project,
    routes: [{ from, via: '', to }],
    services: project.nodes.map((n) => defaults(n.id)),
    pause: null,
    omit: null,
  }
}
export function initial(p: Project, from: string, to: string): Input {
  const A = design(p, from, to)
  A.services = A.services.map((s) => (s.id === to ? { ...s, slots: 2, ms: 700 } : s))
  return {
    transit: 320,
    flows: [{ name: '일반 요청', count: 20, start: 0, interval: 140, deadline: 30000 }],
    A,
    B: null,
  }
}
export function concert(): Input {
  const A = design(validate(shared), 'web', 'sms'),
    B = design(validate(split), 'web', 'sms')
  for (const d of [A, B]) {
    d.routes[0].via = 'queue'
    d.routes.push({ from: 'web', via: 'login', to: d === A ? 'sms' : 'otp' })
    d.services = d.services.map((s) =>
      ['sms', 'otp'].includes(s.id)
        ? { ...s, slots: d === A ? 2 : 1, ms: 900 }
        : { ...s, slots: 8, ms: 120 },
    )
  }
  return {
    transit: 320,
    flows: [
      { name: '공연 알림', count: 18, start: 0, interval: 75, deadline: 30000 },
      { name: '인증번호', count: 4, start: 1950, interval: 640, deadline: 9000 },
    ],
    A,
    B,
  }
}
export function hand(count: number): Input {
  const A = design(
    {
      version: 1,
      title: '한 곳에서 처리',
      nodes: [{ id: 'sms', type: 'worker', name: '발송소' }],
      edges: [],
    },
    'sms',
    'sms',
  )
  A.services[0] = { id: 'sms', slots: count ? 2 : 1, ms: 10, limit: count ? 10 : 1 }
  const flows = [
    { name: '일반 요청', count: count || 3, start: 0, interval: count ? 0 : 5, deadline: 100 },
  ]
  if (count) flows.push({ name: '인증번호', count: 1, start: 1, interval: 0, deadline: 100 })
  if (count) A.routes.push({ ...A.routes[0] })
  return {
    transit: 320,
    flows,
    A,
    B: count ? { ...A, omit: count === 3 ? 'F1-0002' : 'F1-0003' } : null,
  }
}
import one from '../../examples/one-ms.input.json'
import orders from '../../examples/order-103.input.json'
import collision from '../../examples/collision.input.json'
export function scenario(id: string) {
  if (id === 'collision')
    return { input: collision as Input, view: { id: 'F2-0001', time: 3, side: 'B' as const } }
  if (id === 'one-ms')
    return { input: one as Input, view: { id: 'F1-0002', time: 225, side: 'B' as const } }
  if (id === 'order-103')
    return { input: orders as Input, view: { id: 'F1-0103', time: 10325, side: 'A' as const } }
  return { input: concert(), view: { id: 'F2-0001', time: 3330, side: 'A' as const } }
}
