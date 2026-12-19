import { test } from 'node:test';
import { strict as a } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { orbit } from '../load.mjs';
const {calculate, defaults, metric, goal, cases, verdict, sweep, waitTime}=orbit;

test('Concert replays Harbor arrival table and preserves the two latency definitions', async ()=>{
  const fixture=JSON.parse(await readFile(new URL('../examples/Concert.orbit.json',import.meta.url)));
  const r=calculate('concert',defaults('concert'));
  a.deepEqual(r.rows,fixture.arrivals);
  a.deepEqual(metric(r.A,1),{misses:0,max:8370,row:'F2-0001'});
  a.deepEqual(metric(r.B,1),{misses:0,max:2560,row:'F2-0004'});
  a.equal(r.B.find(t=>t.id==='F2-0001').end-1950,1780);
  a.equal(waitTime(r.A.find(t=>t.id==='F2-0001').visits.at(-1)),6590);
  a.equal(metric(r.A,0).max,8220);
  a.equal(metric(r.B,0).max,16245);
});

test('Concert load scan finds the 5→6 switch and counts misses separately',()=>{
  const p=defaults('concert'), rows=sweep('concert',p);
  for(const [count,shared,dedicated,winner] of [[4,2070,2560,'A'],[5,2330,2560,'A'],[6,2970,2560,'B']]){
    const r=rows[count-1];
    a.deepEqual([r.A.max,r.B.max,r.winner],[shared,dedicated,winner]);
  }
  a.equal(rows[19].A.misses,1);
  a.equal(verdict(calculate('concert',{...p,count:20})),'B');
});

test('Non-preemptive priority meets both Concert goals without changing deadlines',()=>{
  const r=calculate('concert',defaults('concert'));
  a.equal(metric(r.C,1).max,2590);
  a.equal(metric(r.C,0).max,10020);
  a.deepEqual(r.C.filter(t=>t.flow===1).map(t=>t.end-t.at),[2070,2330,2590,2025]);
  const visit=id=>r.C.find(t=>t.id===id).visits.at(-1);
  a.equal(waitTime(visit('F2-0003')),810);
  a.equal(visit('F2-0003').enter-visit('F1-0006').start,15);
  a.equal(visit('F2-0003').releasedBy,'F2-0002');
  a.deepEqual(goal('concert',r.C).map(g=>g.exceeded),[0,0]);
  for(const side of ['A','B']) a.ok(goal('concert',r[side]).some(g=>g.exceeded));
});

test('DB cancellation frees the simulated lane and preserves timeout counts',()=>{
  const p=defaults('database');
  const r=calculate('database',p);
  a.equal(metric(r.A,1).misses,4);
  a.equal(metric(r.B,1).misses,0);
  a.ok(metric(r.B,0).max>metric(r.A,0).max);
  const short=calculate('database',{...p,deadline:100});
  a.equal(metric(short.B,1).misses,5);
  a.equal(metric(short.B,1).max,null);
});

test('At equal DB arrival time, only the 2:2 assignment meets both targets',()=>{
  const p=defaults('handoff');
  const r=calculate('handoff',p);
  a.deepEqual([metric(r.A,1).max,metric(r.A,0).max],[700,500]);
  for(const [split,expected,passes] of [[1,[600,1000],false],[2,[300,1000],true],[3,[200,2000],false]]){
    const {B}=calculate('handoff',{...p,split});
    a.deepEqual([metric(B,1).max,metric(B,0).max],expected);
    a.equal(goal('handoff',B).every(g=>!g.exceeded),passes);
    const harder=calculate('handoff',{...p,split,payments:8});
    a.ok(goal('handoff',harder.B).some(g=>g.exceeded));
  }
  a.equal(metric(calculate('handoff',{...p,count:1}).A,1).max,200);
});

test('Cache coalescing starts only one fill for simultaneous readers of the same key',()=>{
  const r=calculate('cache',defaults('cache'));
  const lookups=side=>r[side].filter(t=>!t.flow&&t.visits.some(v=>v.node==='origin')).length;
  a.equal(lookups('A'),16);a.equal(lookups('B'),1);
  a.ok(metric(r.B,1).max<metric(r.A,1).max);
  a.ok(r.B.find(t=>t.id==='F1-0002').visits.some(v=>v.node==='join'&&v.releasedBy==='F1-0001'));
});

test('Payment shortens lock occupancy and still waits for publication',()=>{
  const r=calculate('payment',defaults('payment'));
  const leader=r.B.find(t=>t.id==='F1-0001');
  a.equal(leader.visits.filter(v=>v.node==='lock').length,2);
  a.equal(leader.visits.filter(v=>v.node==='provider').length,1);
  a.equal(leader.visits.some(v=>v.node==='confirm'),false);
  a.equal(r.B.find(t=>t.id==='F1-0002').visits.at(-1).node,'confirm');
  a.ok(r.B.filter(t=>!t.flow).every(t=>t.end>=leader.end));
  a.ok(metric(r.B,1).max<metric(r.A,1).max);
});

test('Every case variant is deterministic and every row produces one trace per design',()=>{
  for(const id of Object.keys(cases)){
    const p=defaults(id), r=calculate(id,p);
    a.deepEqual(r,calculate(id,p));
    for(const side of [r.A,r.B,...(r.C?[r.C]:[])]){
      a.equal(new Set(side.map(t=>t.id)).size,r.rows.length);
      for(const t of side){
        a.ok(t.end>=t.at);
        for(const v of t.visits){a.ok(v.end>=v.enter);a.ok(v.start===null||v.start>=v.enter);}
      }
    }
  }
});

test('The offline Pathfinder catalog has all 433 IDs, with 20 validated experiment links',async()=>{
  const mod=await import('esbuild');
  const built=await mod.build({entryPoints:['src/pathfinder.js'],bundle:true,write:false,format:'esm',platform:'node'});
  const {questions,groups,connected,findQuestions}=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].contents).toString('base64'));
  a.equal(Object.keys(questions).length,433);
  a.equal(groups.length,10);
  a.equal(Object.keys(connected).length,20);
  a.ok(findQuestions('커넥션 풀','데이터베이스').length>=2);
  for(const [id,{lab,patch,nextId,title}] of Object.entries(connected)){
    a.ok(connected[nextId]);
    a.equal(questions[id].title,title);
    a.ok(questions[id].url.startsWith('https://cs-pathfinder.vercel.app/q/'));
    a.ok(orbit.paramOK(lab,{...defaults(lab),...patch}));
  }
});

test('A returning approval queues after a new payment arriving at the same time',()=>{
  const r=calculate('payment',{...defaults('payment'),count:20,capacity:600});
  a.deepEqual([metric(r.A,1).max,metric(r.B,1).max],[848,203]);
  a.deepEqual([metric(r.A,0).max,metric(r.B,0).max],[857,921]);
  const lead=r.B.find(row=>row.id==='F1-0001');
  const later=r.B.find(row=>row.id==='F1-0020');
  const commit=lead.visits.at(-1);
  a.deepEqual([later.at,later.visits[0].start,later.visits[0].end],[665,842,876]);
  a.deepEqual([commit.enter,commit.start,commit.end,commit.releasedBy],[665,876,921,later.id]);
  const held=orbit.nodeActivity(r.A,'lock',600).busy.map(({row})=>row.id);
  a.deepEqual(orbit.nodeActivity(r.A,'provider',600).busy.map(({row})=>row.id),held);
  a.deepEqual(held,['F1-0001']);
});

test('Cache counters distinguish origin calls, joined waits, and the first hit',()=>{
  const r=calculate('cache',{...defaults('cache'),count:21});
  a.deepEqual(orbit.cacheEvidence(r.B,632)[0],{originRead:1,joined:19,queued:0,hit:0});
  a.deepEqual(orbit.cacheEvidence(r.B,664)[0],{originRead:1,joined:19,queued:0,hit:1});
  a.deepEqual(orbit.cacheEvidence(r.B)[1],{originRead:3,joined:0,queued:1,hit:0});
  a.equal(waitTime(r.B.find(row=>row.id==='F1-0020').visits.find(v=>v.node==='join')),12);
});
