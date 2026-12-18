import { build } from 'esbuild'
import { readFile } from 'node:fs/promises'
const license = await readFile('LICENSE', 'utf8')
await build({
  entryPoints: ['replay.ts'],
  platform: 'node',
  format: 'esm',
  target: 'node22',
  bundle: true,
  outfile: 'dist/orbit-replay.mjs',
  banner: { js: '/*\n' + license + '*/' },
})
