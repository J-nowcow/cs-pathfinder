import { writeFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { loadManuscripts } from './daily-manuscripts.mjs';
import { loadPairs } from './daily-pairs.mjs';

const cases = await loadManuscripts('manuscripts', { complete: true });
const pairs = await loadPairs('원리연결.md', cases, { complete: true });
const { outputFiles } = await build({
  stdin: { resolveDir: process.cwd(), contents: `
    import { dailyCases, pairNote } from './src/daily-model.js';
    import { dailyConnection } from './src/daily-connections.js';
    import { questions } from './src/pathfinder.js';
    import principles from './src/practice-principles.json';
    const direct = incident => {
      const note = pairNote(incident.id);
      return [dailyConnection(incident), note?.link].filter(link => link?.name === 'indexed')
        .filter((link, index, all) => all.findIndex(other => other.id === link.id) === index)
        .map(link => ({ id: link.id, title: questions[link.id].title }));
    };
    console.log(JSON.stringify({
      practice: principles.map(p => {
        const incident = dailyCases.find(item => item.id === p.id);
        const note = pairNote(p.id);
        return { case: p.id, title: incident.title, keyword: incident.keyword, basicQuestions: direct(incident),
          pairedConnection: note?.explanation ?? null, practiceQuestion: p.pathfinder, practiceConnection: p.explain };
      }),
      index: dailyCases.map(incident => ({ case: incident.id, title: incident.title, questions: direct(incident) })),
    }));
  ` }, define: { __ORBIT_DAILY_CASES__: JSON.stringify(cases), __ORBIT_DAILY_PAIRS__: JSON.stringify(pairs) },
  bundle: true, write: false, platform: 'node',
});
const output = [];
new Function('console', outputFiles[0].text)({ log: value => output.push(value) });
const catalog = JSON.parse(output[0]);
await writeFile(process.argv[2], JSON.stringify(catalog, null, 2) + '\n');
console.log(catalog.practice.length, catalog.index.length, catalog.index.filter(item => item.questions.length).length);
