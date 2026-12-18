import { test } from 'node:test';
import { strict as a } from 'node:assert';
import { orbit } from '../load.mjs';
const {base,append,records,archive,mergeArchive,parseArchive,publicState}=orbit;

function storage(){
  const data=new Map();
  return {setItem:(k,v)=>data.set(k,v),getItem:k=>data.get(k)??null,removeItem:k=>data.delete(k),key:i=>[...data.keys()][i],get length(){return data.size;}};
}
test('Predictions, decisions and visits are immutable and exports merge without duplication',()=>{
  const s=storage(), d=base('concert');
  d.prediction='A';d.reason='같은 자리를 둘 다 쓸 수 있어요.';
  const p=append('prediction',d,s);
  d.prediction='B';d.choice='B';d.notes='공유에서 6초 이상을 기다렸어요.';
  const decision=append('decision',d,s);
  append('topic',{id:'isolation',origin:publicState(d),parent:null,attempt:decision.id},s);
  append('question',{text:'자리를 더 낼 수 있을까?',origin:publicState(d),parent:'isolation',targetType:'case',target:'database',attempt:decision.id},s);
  const output=archive(s);
  const imported=storage();
  a.equal(mergeArchive(output,imported),4);
  a.equal(mergeArchive(output,imported),0);
  a.equal(records(imported).find(r=>r.id===p.id).data.prediction,'A');
  a.ok(!JSON.stringify(publicState(d)).includes(d.notes));
  a.deepEqual(archive(imported),output);
});

test('A rejected import cannot partially change the destination',()=>{
  const s=storage(), d={...base('concert'),prediction:'A',reason:'비교 전 가설'};
  const existing=append('prediction',d,s);
  const incoming=storage();
  append('prediction',d,incoming);
  const body=JSON.parse(archive(incoming));
  body.records.push({...existing,data:{...existing.data,reason:'다른 가설'}});
  a.throws(()=>mergeArchive(JSON.stringify(body),s),/다른 내용/);
  a.equal(records(s).length,1);
  body.records[1].data.p.count=-9;
  a.throws(()=>parseArchive(JSON.stringify(body)),/잘못된 항목/);
  a.throws(()=>parseArchive('bad JSON'),/읽을 수 없어요/);
});
