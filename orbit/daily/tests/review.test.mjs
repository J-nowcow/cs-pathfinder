import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {review} from '../load-review.mjs';
import {orbit} from '../load.mjs';

const aligned={scenario:'midnight',offset:0,mine:'shared',evidence:null,previous:null};
const values=(id,offset,plan)=>review.experiment(id,offset,plan).measures.map(x=>x.max).reverse();

test('original workload matches the first ten minutes and reveals the adjacent failure',()=>{
  assert.deepEqual(values('midnight',0,'shared'),[700,500]);
  assert.deepEqual(values('midnight',0,'priority'),[200,700]);
  assert.deepEqual(values('midnight',1,'priority'),[699,500]);
  const hit=review.boundary('midnight','priority');
  assert.deepEqual(hit,{before:0,after:1,beforeMs:200,afterMs:699,jump:499,row:'F2-0007',offset:1});
  const row=review.experiment('midnight',1,'priority').rows.find(row=>row.id===hit.row);
  assert.deepEqual([row.at,row.visits[0].start,row.end],[1,600,700]);
});

test('holding batch admission repairs the same requests and retains their original deadlines',()=>{
  assert.deepEqual(values('midnight',1,'hold1'),[200,701]);
  assert.deepEqual(values('midnight',0,'hold1'),[200,700]);
  assert.deepEqual(values('midnight',1,'hold500'),[200,1000]);
  assert.deepEqual(values('midnight',300,'hold300'),[200,1000]);
  assert.deepEqual(values('midnight',400,'hold0'),[300,500]);
  const passesAt=(offset,hold)=>review.resultKind(review.experiment('midnight',offset,'hold'+hold))===0;
  const validHolds=offset=>review.ranges(500,hold=>passesAt(offset,hold)).filter(x=>x.kind);
  assert.deepEqual(validHolds(300),[{start:300,end:500,kind:true}]);
  assert.deepEqual(validHolds(301),[]);
  assert.deepEqual(validHolds(399),[]);
  assert.equal(passesAt(400,0),true);
  const before=review.experiment('midnight',-1,'priority').rows.find(row=>row.id==='F1-0001');
  assert.equal(before.at,1);
  assert.ok(before.visits[0].start>=before.at);
});

test('branch office workload requires reconsidering the best design',()=>{
  assert.deepEqual(values('closing',120,'priority'),[400,640]);
  assert.deepEqual(values('closing',120,'hold1'),[401,641]);
  assert.deepEqual(values('closing',120,'split1'),[400,640]);
  assert.deepEqual(values('closing',120,'split2'),[200,960]);
  assert.deepEqual(values('closing',120,'split3'),[200,1920]);
  assert.deepEqual(review.coverage('closing','hold1'),{passed:282,total:501,firstMiss:2});
  assert.deepEqual(review.coverage('closing','split2'),{passed:501,total:501,firstMiss:null});
  assert.deepEqual(values('closing',2,'hold1'),[519,641]);
  assert.deepEqual(values('midnight',0,'split2'),[400,1000]);
});

test('prompt admits only finite experiment values and recomputes trace evidence',()=>{
  assert.equal(review.validQuery(aligned),true);
  for (const invalid of [{...aligned,history:'private'}, {...aligned,offset:1.5},{...aligned,mine:'hold501'},
    {...aligned,evidence:'F2-0007'}, {...aligned,evidence:'F1-0006',previous:'shared'}, {...aligned,mine:'constructor'}])
    assert.equal(review.validQuery(invalid),false);
  const evidence=review.makePrompt({...aligned,offset:1,evidence:'F2-0007',previous:'priority'});
  assert.match(evidence,/도착은 1ms, DB 줄 진입은 1ms, 처리 시작은 600ms, 완료는 700ms/);
  assert.match(evidence,/최장 결제 699ms, 최장 정산 500ms/);
});

test('saved model examples are valid, arbitrary condition changes are refused',async()=>{
  for (const name of ['review-example','review-gemini']) {
    const raw=await readFile(new URL('../src/'+name+'.json',import.meta.url),'utf8');
    const parsed=review.decodeProposal(raw);
    assert.equal(review.validProposal(parsed),true);
    assert.equal(review.validProposal({...parsed,offset:1}),false);
    assert.equal(review.validProposal({...parsed,paymentMs:-5}),false);
  }
  assert.throws(()=>review.decodeProposal('a'.repeat(4097)));
});

test('review archives replay and deduplicate while preserving existing event format',()=>{
  const map=new Map();
  const store={get length(){return map.size;},key:i=>[...map.keys()][i],getItem:key=>map.get(key)??null,
    setItem:(key,val)=>map.set(key,val),removeItem:key=>map.delete(key)};
  const data={scenario:'closing',offset:1,mine:'split2',prediction:200,reason:'capacity',evidence:'F2-0004',
    advice:null,compared:false,first:{mine:'split2',offset:1,reason:'capacity',seen:false,measured:false},exposure:'unseen'};
  const record=orbit.append('review',data,store);
  const exported=orbit.archive(store);
  assert.equal(orbit.mergeArchive(exported,store),0);
  map.clear();
  assert.equal(orbit.mergeArchive(exported,store),1);
  assert.deepEqual(orbit.records(store),[record]);
  assert.equal(review.validReview({...data,evidence:'F2-0007'}),false);
});
