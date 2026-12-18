import './cli-build.mjs'
import { build } from 'esbuild'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
const read = (p) => readFile(p, 'utf8')
const licenses = await Promise.all(
  [
    'react',
    'react-dom',
    'scheduler',
    'three',
    'lucide-react',
    '@dagrejs/dagre',
    '@dagrejs/graphlib',
    'pretendard',
  ].map(
    async (n) =>
      n +
      '\n' +
      (await read('node_modules/' + n + '/' + (n === 'pretendard' ? 'dist/LICENSE.txt' : 'LICENSE'))),
  ),
)
licenses.unshift('Orbit Harbor\n' + (await read('LICENSE')))
const reef = await readFile('assets/reef.webp')
licenses.push(
  'reef.webp — original generated reef albedo for Orbit Harbor, December 2026. All structures, lighting, water and motion generated at runtime.',
)
const worker = (
  await build({
    entryPoints: ['src/lab/worker.ts'],
    bundle: true,
    platform: 'browser',
    format: 'iife',
    write: false,
    minify: true,
    target: 'es2022',
  })
).outputFiles[0].text
const font = await readFile('node_modules/pretendard/dist/web/variable/woff2/PretendardVariable.woff2')
const {
  outputFiles: [js],
} = await build({
  entryPoints: ['src/main.tsx'],
  platform: 'browser',
  bundle: true,
  write: false,
  format: 'iife',
  minify: true,
  target: 'es2022',
  legalComments: 'none',
  define: {
    ORBIT_REEF: JSON.stringify('data:image/webp;base64,' + reef.toString('base64')),
    ORBIT_WORKER: JSON.stringify(worker),
    'process.env.NODE_ENV': '"production"',
  },
})
const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; font-src data:; style-src 'unsafe-inline'; img-src blob: data:; worker-src blob:; connect-src 'none'"><link rel="icon" href="data:,"><title>Orbit Harbor · 결제와 정산</title><style>@font-face{font-family:Pretendard;src:url(data:font/woff2;base64,${font.toString('base64')});font-weight:100 900;font-display:swap}${await read('src/style.css')}${await read('src/lab/style.css')}${await read('src/harbor/style.css')}</style></head><body><div id="root"></div><script>${js.text.replace(/<\/script/gi, '<\\/script')}</script><script type="text/plain" id="third-party-licenses">${licenses.join('\n\n')}</script></body></html>`
await mkdir('dist', { recursive: true })
await writeFile('dist/Orbit-Harbor.html', html)
console.log('dist/Orbit-Harbor.html', Buffer.byteLength(html), 'bytes')
