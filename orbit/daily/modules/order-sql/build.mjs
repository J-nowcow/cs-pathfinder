import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = new URL('./', import.meta.url);
const { build } = createRequire(process.env.ORBIT_SQL_DEPENDENCIES || import.meta.url)('esbuild');
const read = (path, encoding = 'utf8') => readFile(new URL(path, root), encoding);
const put = (path, data) => writeFile(new URL(path, root), data);
const [conditions, geminiSource, vendor, wasm, css, sqliteNotice, emscriptenNotice, orbitNotice, muslNotice] = await Promise.all([
  read('src/conditions.json'), read('src/주문-Gemini.json'), read('vendor/sqlite3.js'), read('vendor/sqlite3.wasm', 'base64'), read('src/lab.css'),
  read('vendor/SQLITE-NOTICE.txt'), read('vendor/EMSCRIPTEN-LICENSE'), read('vendor/ORBIT-LICENSE'), read('vendor/MUSL-COPYRIGHT'),
]);
const gemini = JSON.parse(JSON.parse(geminiSource).response);
const common = {
  absWorkingDir: fileURLToPath(root), bundle: true, format: 'iife',
  target: 'es2022', write: false, legalComments: 'inline', minify: true,
};
const worker = await build({
  ...common, entryPoints: ['src/worker.js'],
  define: { __ORBIT_SQL_WASM__: JSON.stringify(wasm), __ORBIT_SQL_CONDITIONS__: conditions },
});
const module = await build({
  ...common, entryPoints: ['src/lab.js'], globalName: 'OrbitOrderSql',
  define: {
    __ORBIT_SQL_CAPTURE__: geminiSource,
    __ORBIT_SQL_WORKER__: JSON.stringify(vendor + '\n' + worker.outputFiles[0].text),
    __ORBIT_SQL_CONDITIONS__: conditions,
    __ORBIT_SQL_GEMINI__: JSON.stringify({ first: gemini.first, second: gemini.second }),
  },
});
const legal = sqliteNotice + '\n/*! Emscripten license\n' + emscriptenNotice
  + '\nOrbit license\n' + orbitNotice + '\n*/\n'
  + '/*! musl libc notice (original text) */\nvoid ' + JSON.stringify(muslNotice) + ';\n';
const js = legal + module.outputFiles[0].text;
const safeScript = js.replace(/<\/script/gi, '<\\/script');
await put('order-sql.js', js);
await put('order-sql.css', css);
await put('Orbit-주문-SQL.html', `<!doctype html>
<html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; worker-src blob:; img-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'">
<link rel="icon" href="data:,">
<title>주문 20개가 들어갈 자리 · Orbit</title>
<style>body{margin:0;background:#e9efe5;color:#164f3d;font:16px/1.5 system-ui,sans-serif}body>main{padding:28px}body>main button{padding:10px}
${css}</style></head><body><main><h1>주문 20개가 들어갈 자리</h1>
<button type="button" id="open">SQLite 실험 열기</button></main>
<script>${safeScript}
const orderLab = OrbitOrderSql.createOrderSqlLab();
document.querySelector('#open').addEventListener('click', () => orderLab.open());
orderLab.open();
</script></body></html>\n`);
