import assert from 'node:assert/strict';
import {test} from 'node:test';
import {orbit as o} from '../load.mjs';

const peak = (rows,flow) => Math.max(...rows.filter(r=>r.flow===flow).map(r=>r.end-r.at));
const pair = rows => [peak(rows,1),peak(rows,0)];
const p = o.defaults('handoff');

test('Six payments: 2:2 is the only successful original plan; all four fail at seven',()=>{
  const atSix=[[700,500],[600,1000],[300,1000],[200,2000]];
  const atSeven=[[700,500],[700,1000],[400,1000],[300,2000]];
  for (const [payments,answers] of [[6,atSix],[7,atSeven]]) {
    for (const [split,answer] of answers.entries()) {
      const r=o.calculate('handoff',{...p,payments,split:split||2})[split?'B':'A'];
      assert.deepEqual(pair(r),answer);
      assert.equal(o.goal('handoff',r).every(g=>g.exceeded===0),payments===6&&split===2);
    }
  }
});

test('The shared payment-first rule is nonpreemptive and only reorders simultaneous arrivals',()=>{
  const now=o.calculate('handoff',{...p,payments:7});
  const late=o.calculate('handoff',{...p,payments:7,payDelay:1});
  assert.deepEqual(pair(now.C),[200,700]);
  assert.deepEqual(pair(late.C),[699,500]);
  assert.deepEqual(late.C.filter(r=>r.flow).map(r=>r.end),[600,600,600,600,700,700,700]);
  assert.ok(late.C.filter(r=>!r.flow).every(r=>r.at===0&&r.visits[0].start===0&&r.end===500));
  assert.ok(late.C.filter(r=>r.flow).every(r=>r.at===1&&r.visits[0].start>=500));
  const byTime=rows=>{
    for(let time=0;time<=700;time++){
      const active=rows.filter(r=>r.visits[0].start<=time&&time<r.end);
      assert.ok(active.length<=4,'connection count at '+time);
    }
  };
  byTime(now.C);
  byTime(late.C);
});

test('Handoff situations accept old parameters, new order, and the explicit 1ms variant',()=>{
  const old=o.publicState(o.base('handoff'));
  assert.equal(o.publicOK(old),true);
  assert.equal(o.publicOK({...old,side:'B'}),true);
  assert.equal(o.publicOK({...old,side:'C',p:{...old.p,payments:7,payDelay:1}}),true);
  assert.equal(o.publicOK({...old,side:'C',p:{...old.p,payments:7,payDelay:2}}),false);
  assert.equal(o.publicOK({...old,side:'D'}),false);
});

test('Independent millisecond scheduler matches every concert dispatch interval',()=>{
  const result=o.calculate('concert',o.defaults('concert'));
  for(const policy of ['A','B','C']) {
    // Notices traverse web, seat API and queue. OTP traverses web and login API.
    // Each upstream service plus the next hop costs 120 + 320 ms in the fixture.
    const input=result.rows.map(row=>({...row, arrival:row.at+(row.flow?2:3)*(120+320)}));
    const desk=Array.from({length:2},()=>0);
    const line=[];
    const expected=new Map();
    for(let time=0;expected.size<input.length&&time<18000;time++){
      line.push(...input.filter(r=>r.arrival===time));
      for(const [lane,freeAt] of desk.entries()){
        if(freeAt>time) continue;
        const fast=line.findIndex(r=>r.flow===1);
        const slow=line.findIndex(r=>r.flow===0);
        const index=policy==='B' ? lane===0 ? slow : fast : policy==='C'&&fast>=0 ? fast : line.length ? 0 : -1;
        if(index<0) continue;
        const [r]=line.splice(index,1);
        desk[lane]=time+900;
        expected.set(r.id,[r.arrival,time,time+900]);
      }
    }
    assert.equal(expected.size,22);
    for(const r of result[policy]){
      const v=r.visits.at(-1);
      assert.deepEqual([v.enter,v.start,r.end],expected.get(r.id),policy+' '+r.id);
    }
  }
});
