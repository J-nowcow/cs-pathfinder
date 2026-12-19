import { build } from 'esbuild';
import { randomUUID } from 'node:crypto';
import { loadPairs } from './tools/daily-pairs.mjs';
import { loadManuscripts } from './tools/daily-manuscripts.mjs';
import { readFile, writeFile, mkdir, rename, rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const base = new URL('./', import.meta.url);
const practice = process.argv.includes('--practice');
const pathArgument = process.argv.slice(2).find(arg => arg !== '--practice');
const output = pathArgument ? resolve(pathArgument) : fileURLToPath(new URL(practice ? 'dist/Orbit-Practice.html' : 'dist/Orbit.html',base));
await mkdir(dirname(output), { recursive: true });
const manuscripts = await loadManuscripts(process.env.ORBIT_DAILY_MANUSCRIPTS || fileURLToPath(new URL('manuscripts', base)),
  { complete: process.env.ORBIT_DAILY_COMPLETE === '1' });
const pairs = await loadPairs(process.env.ORBIT_DAILY_CONNECTIONS || fileURLToPath(new URL('원리연결.md', base)),
  manuscripts, { complete: process.env.ORBIT_DAILY_PAIRS_COMPLETE === '1' });
const bundle = await build({
  absWorkingDir: fileURLToPath(base),
  entryPoints: ['src/app.js'],
  define: { __ORBIT_DAILY_CASES__: JSON.stringify(manuscripts), __ORBIT_DAILY_PAIRS__: JSON.stringify(pairs),
    __ORBIT_PRACTICE__: JSON.stringify(practice) },
  bundle: true, format: 'iife', target: 'es2022', write: false, legalComments: 'inline',
});
const cssFiles = ['src/style.css','src/shift.css','src/shift-stage.css','src/review.css','src/daily.css'];
let sqlScript = '';
if (practice) {
  await import('./modules/order-sql/build.mjs');
  cssFiles.push('src/practice.css', 'src/encore.css', 'modules/order-sql/order-sql.css');
  sqlScript = await readFile(new URL('modules/order-sql/order-sql.js', base), 'utf8');
}
const styles = await Promise.all(cssFiles.map(file => readFile(new URL(file,base),'utf8')));
const artFiles = ['concert-ticket','night-city'];
const crops = await Promise.all(artFiles.map(name => readFile(new URL('assets/'+name+'.webp',base))));
const image = index => 'url(data:image/webp;base64,'+crops[index].toString('base64')+')';
const css = [...styles, ':root{--shift-concert-art:'+image(0)+';--shift-handoff-art:'+image(1)+'}'].join('\n');
const html = await readFile(new URL('src/page.html',base),'utf8');
const generated = html.replace('/* CSS */', () => css)
  .replace('/* JS */', () => (sqlScript + '\n' + bundle.outputFiles[0].text).replace(/<\/script/gi, '<\\/script'));
const temporary = output + '.' + randomUUID();
try {
  await writeFile(temporary, generated);
  await rename(temporary, output);
} finally {
  await rm(temporary, { force: true });
}
