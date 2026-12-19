import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { audit, firstQuery, pages, seedSQL } from '../src/model.js';

const read = file => readFile(new URL(file, import.meta.url), 'utf8');
const { conditions } = JSON.parse(await read('../src/conditions.json'));
const { first, second } = JSON.parse(JSON.parse(await read('../src/주문-Gemini.json')).response);
const cli = spawnSync('sqlite3', ['-version'], { encoding: 'utf8' });
if (cli.status !== 0) throw new Error(cli.error?.message ?? cli.stderr);
console.log(JSON.stringify({ type: 'metadata', engine: 'SQLite CLI', version: cli.stdout.trim() }));

for (const [index, condition] of conditions.entries()) {
  for (const [name, query, verdicts] of [
    ['baseline', firstQuery, [false, true, true, false, false]],
    ['Gemini A', first, [true, true, true, true, true]],
    ['Gemini B', second, [true, true, true, true, false]],
  ]) {
    const results = pages.map(page => {
      const input = seedSQL(condition.raw) + '.parameter init\n'
        + '.parameter set :page_size 20\n.parameter set :offset ' + page * 20 + '\n'
        + '.parameter set :page ' + (page + 1) + '\n' + query.replace(/;?\s*$/, ';') + '\n';
      const run = spawnSync('sqlite3', ['-bail', '-json', ':memory:'], { input, encoding: 'utf8' });
      assert.equal(run.status, 0, run.stderr);
      const rows = JSON.parse(run.stdout || '[]').map(row => [row.order_id, row.item_no]);
      return { columns: ['order_id', 'item_no'], rows, integer: rows.map(row => row.every(Number.isInteger)) };
    });
    const checked = audit(condition.raw, results);
    assert.equal(checked.good, verdicts[index]);
    if (index === 4 && name !== 'baseline') {
      const id21Page = results.findIndex(({ rows }) => rows.some(([id]) => id === 21)) + 1;
      assert.equal(id21Page, name === 'Gemini A' ? 2 : 1);
    }
    console.log(JSON.stringify({ condition: index, query: name, good: checked.good,
      rows: results.map(page => page.rows.length), orders: checked.pages.map(page => page.orders),
      pageErrors: checked.pages.map(({ missing, clipped, outside }) => ({ missing, clipped, outside })) }));
  }
}
