import { writeFile } from 'node:fs/promises';
import { practiceById, practiceCases, winningPlans } from '../src/practice-model.js';
import { externalQuestion } from '../src/practice-external-model.js';

const output = process.argv[2];
if (!output) throw new Error('Usage: node tools/practice-external-audit.mjs output.json');
const rows = [];
for (const incident of practiceCases) {
  for (let condition = 0; condition < incident.input.length; condition++) {
    const all = incident.sources(incident.input[condition]).map((_, index) => index);
    const selections = Array.from({ length: 2 ** all.length }, (_, mask) => all.filter(index => mask & (1 << index)));
    for (const selection of selections) {
      const { tag, prompt, selected } = externalQuestion(incident, condition, selection);
      rows.push({ case: incident.id, condition, selected, tag, prompt });
    }
  }
}
const primary = [
  { case: '06-11', condition: 2, boundary: '299ms', source: '호출 헤더' },
  { case: '06-11', condition: 1, boundary: '300ms', source: '호출 헤더' },
  { case: '05-01', condition: 3, boundary: '799건/초', source: '발송 계정 계약서' },
  { case: '05-01', condition: 2, boundary: '800건/초', source: '발송 계정 계약서' },
].map(item => ({ ...item, prompts: rows.filter(row => row.case === item.case && row.condition === item.condition
  && (!row.selected.length || row.selected.length === 1 && row.selected[0] === item.source)) }));
const samePrompt = Map.groupBy(rows, row => row.prompt);
const disputed = [...samePrompt.values()].filter(group => {
  const pools = group.map(row => new Set(winningPlans(practiceById[row.case], row.condition).plans.map(plan => JSON.stringify(plan))));
  return ![...pools[0]].some(plan => pools.every(pool => pool.has(plan)));
});
const grouping = { uniquePrompts: samePrompt.size, noCommonBestGroups: disputed.length,
  noCommonBestRows: disputed.flat().length };
await writeFile(output, JSON.stringify({ format: 'orbit-external-prompt-audit/1', count: rows.length, grouping, primary, rows }, null, 2) + '\n');
console.log(rows.length + ' prompts / ' + new Set(rows.map(row => row.case + ':' + row.condition)).size + ' conditions');
