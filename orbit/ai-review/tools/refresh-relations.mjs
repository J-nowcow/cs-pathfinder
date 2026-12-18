import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';

const input=process.argv[2];
if(!input) throw new Error('Usage: node tools/refresh-relations.mjs ../../code/data/relations.ts');
const {outputFiles}=await build({entryPoints:[input],platform:'node',format:'esm',bundle:true,write:false});
const {SEED_RELATIONS}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
const catalog=JSON.parse(await readFile(new URL('../examples/pathfinder-index.json',import.meta.url),'utf8'));
const titles=new Map();
for(const {id,title} of catalog){
  titles.set(title,titles.has(title)?null:id);
}
const links=new Map(catalog.map(({id})=>[id,new Set()]));
// The public question's hand-picked connections that are in this edition.
links.get('5d9cb401-d07f-46db-885b-c2a94c063919').add('e4cbccfc-2e05-4eb2-a1db-fce3f0a1a54c').add('4254c2de-20b8-4bde-9899-76f1e9d2fa0e');
const known=SEED_RELATIONS.filter(r=>r.votes>=2).sort((a,b)=>b.votes-a.votes);
for(const relation of known){
  const from=titles.get(relation.fromQuestion), to=titles.get(relation.toQuestion);
  if(from&&to&&from!==to)links.get(from).add(to);
}
for(const relation of known){
  const from=titles.get(relation.fromQuestion), to=titles.get(relation.toQuestion);
  if(from&&to&&from!==to)links.get(to).add(from);
}
const snapshot=[...links].filter(([,ids])=>ids.size).map(([id,ids])=>JSON.stringify([id,[...ids].slice(0,2)]));
await writeFile(new URL('../examples/pathfinder-relations.json',import.meta.url),'[\n  '+snapshot.join(',\n  ')+'\n]\n');
console.log(snapshot.length+' catalog questions with existing links');
