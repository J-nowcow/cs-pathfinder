import type { FloatNetwork } from './float'

export const scheduleNetwork: FloatNetwork = {
  order: ['A', 'B', 'C', 'D'],
  predecessors: { A: [], B: ['A'], C: ['A'], D: ['B', 'C'] },
  paths: [['A', 'B', 'D'], ['A', 'C', 'D']],
}

export const scheduleDefaults = { A: 2, B: 6, C: 4, D: 4 }
