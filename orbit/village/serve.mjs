import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
const server = createServer(async (req, res) => {
  if (
    !['/', '/orbit/village', '/orbit/village/', '/Orbit-Architect.html'].includes(req.url.split('?')[0])
  ) {
    res.writeHead(404).end()
    return
  }
  try {
    const data = await readFile(new URL('dist/Orbit-Architect.html', import.meta.url))
    res
      .writeHead(200, { 'content-type': 'text/html;charset=utf-8', 'cache-control': 'no-store' })
      .end(data)
  } catch {
    res.writeHead(503).end('Run npm run build first')
  }
})
server.listen(Number(process.argv[2] ?? 0), '127.0.0.1', () =>
  console.log('http://127.0.0.1:' + server.address().port + '/orbit/village'),
)
