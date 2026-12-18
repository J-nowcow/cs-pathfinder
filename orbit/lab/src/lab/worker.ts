import { sweep } from './sweep'
import { execute, restore, type Session } from './file'
import { indexRun, type Index } from './index'
export type Playback = Session & { indices: { A: Index; B: Index | null }; times: number[] }
self.onmessage = async ({ data }) => {
  try {
    if (data?.kind === 'sweep') {
      self.postMessage({
        sweep: sweep(data.input, data.range, (progress) => self.postMessage({ progress })),
      })
      return
    }
    const s = typeof data === 'string' ? await restore(data) : await execute(data)
    const { input } = s
    const A = indexRun(s.A, input.A, input.transit)
    const B = s.B && input.B ? indexRun(s.B, input.B, input.transit) : null
    const times = [...new Set([...A.times, ...(B?.times ?? [])])].sort((a, b) => a - b)
    const result: Playback = { ...s, indices: { A, B }, times }
    self.postMessage({ result })
  } catch (e) {
    self.postMessage({ error: (e as Error).message })
  }
}
