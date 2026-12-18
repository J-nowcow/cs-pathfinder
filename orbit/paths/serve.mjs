import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
const port = Number(process.argv[2] ?? 56174);
const file = process.argv[3] ?? new URL('./dist/Orbit.html',import.meta.url);
createServer(async (req,res)=>{
  const path=new URL(req.url,'http://127.0.0.1').pathname;
  if(!['GET','HEAD'].includes(req.method)) return res.writeHead(405).end();
  if(!['/','/orbit/paths','/orbit/paths/','/Orbit.html'].includes(path)) return res.writeHead(404).end();
  try {
    const body=await readFile(file);
    res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});
    res.end(req.method==='GET'?body:undefined);
  } catch {
    res.writeHead(503).end('Run npm run build first.');
  }
}).listen(port,'127.0.0.1',()=>console.log('http://127.0.0.1:'+port+'/orbit/paths'));
