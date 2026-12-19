import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {spawn, execFile} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {review} from './load-review.mjs';

const port = Number(process.argv[2] ?? 56249);
if (![1024,65535].every((bound,index) => index ? port<=bound : port>=bound) || !Number.isInteger(port)) throw new Error('Invalid port');
const host = '127.0.0.1:' + port;
const origin = 'http://' + host;
const routes = new Set(['/','/orbit/paths','/orbit/paths/','/Orbit.html','/Orbit-AI.html','/Orbit-Daily.html','/updated.html']);
const html = new URL('./dist/Orbit.html', import.meta.url);
const executable = fileURLToPath(new URL('./dist/orbit-inference', import.meta.url));
const token = randomBytes(32).toString('hex');
const headers = {'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer',
  'cross-origin-resource-policy':'same-origin','x-frame-options':'DENY',
  'content-security-policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; font-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"};
let current = null;
let lastCall = 0;

function json(res, status, data) {
  if (res.destroyed) return;
  res.writeHead(status,{...headers,'content-type':'application/json; charset=utf-8'});
  res.end(JSON.stringify(data));
}

async function infer(prompt,res) {
  return new Promise((resolve,reject) => {
    const child = spawn(executable,[],{stdio:['pipe','pipe','ignore'],env:{PATH:'/usr/bin:/bin',LANG:'en_US.UTF-8'}});
    let size = 0, error = '';
    const chunks = [];
    const stop = reason => { error ||= reason; child.kill('SIGKILL'); };
    const onClose = () => stop('cancelled');
    res.once('close',onClose);
    const timer = setTimeout(() => stop('timeout'),35000);
    child.on('error',() => {error ||= 'unavailable';});
    child.stdin.on('error',() => {});
    child.stdout.on('data',chunk => {
      size += chunk.length;
      if (size>8192) stop('format');
      else chunks.push(chunk);
    });
    child.on('close',code => {
      clearTimeout(timer);
      res.off('close',onClose);
      if (error || code!==0) reject(new Error(error || 'unavailable'));
      else {
        try {resolve(review.decodeProposal(Buffer.concat(chunks).toString('utf8')));}
        catch {reject(new Error('format'));}
      }
    });
    child.stdin.end(prompt);
  });
}

createServer({requestTimeout:10000,headersTimeout:5000},async (req,res) => {
  if (req.headers.host!==host || req.socket.remoteAddress!=='127.0.0.1' ||
    req.headers.origin && req.headers.origin!==origin || req.headers['sec-fetch-site']==='cross-site')
    return json(res,403,{error:'origin'});
  const path = req.url?.split('?')[0];
  if (path==='/api/review/status' && req.method==='GET') {
    let available = false;
    try {available = (await promisify(execFile)(executable,['--status'],{timeout:2000})).stdout.trim()==='available';}
    catch { /* The HTML still supports offline review. */ }
    return json(res,200,{available,token});
  }
  if (path==='/api/review' && req.method==='POST') {
    if (req.headers.origin!==origin || req.headers['x-orbit-session']!==token) return json(res,403,{error:'origin'});
    const size = Number(req.headers['content-length']);
    if (req.headers['content-type']!=='application/json' || !Number.isInteger(size) || size<2 || size>400) {
      req.resume();
      return json(res,400,{error:'format'});
    }
    if (current || Date.now()-lastCall<350) { req.resume(); return json(res,429,{error:'busy'}); }
    let query;
    try {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      query = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch { return json(res,400,{error:'format'}); }
    if (!review.validQuery(query)) return json(res,400,{error:'format'});
    if (current) return json(res,429,{error:'busy'});
    if (res.destroyed) return;
    lastCall = Date.now();
    current = infer(review.makePrompt(query),res);
    try {json(res,200,{proposal:await current});}
    catch (error) {json(res,503,{error:error.message});}
    finally {current=null;}
    return;
  }
  if (!routes.has(path)) return json(res,404,{error:'route'});
  if (!['GET','HEAD'].includes(req.method)) return json(res,405,{error:'method'});
  try {
    const body = await readFile(html);
    res.writeHead(200,{...headers,'content-type':'text/html; charset=utf-8'});
    res.end(req.method==='GET' ? body : undefined);
  } catch { json(res,503,{error:'build'}); }
}).listen(port,'127.0.0.1',() => console.log(origin+'/orbit/paths#/review'));

