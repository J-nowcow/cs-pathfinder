import initializeSQLite from '../starskein-sql-runtime/index.mjs'
import { runPractice } from './engine.mjs'

self.onmessage = async ({ data: { binary, request } }) => {
  try {
    const compiled = await WebAssembly.compile(binary)
    const sqlite = await initializeSQLite({
      wasmMemory: new WebAssembly.Memory({ initial: 128, maximum: 512 }),
      noFSInit: true,
      instantiateWasm(imports, receive) {
        receive(new WebAssembly.Instance(compiled, imports))
      },
    })
    self.postMessage({ result: runPractice(sqlite, request) })
  } catch (error) {
    self.postMessage({ error: error.message.slice(0, 200) })
  }
  self.close()
}
