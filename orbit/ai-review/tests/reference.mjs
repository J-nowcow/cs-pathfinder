import { readFile } from 'node:fs/promises';
import { strict as a } from 'node:assert';
import { join } from 'node:path';
import { orbit } from '../load.mjs';
const path=process.argv[2];
if(!path) throw new Error('Pass the directory with concert-40.csv and db-4.csv.');
async function csv(name){
  return (await readFile(join(path,name),'utf8')).trim().split(/\r?\n/).slice(1).map(line=>line.split(','));
}
const {calculate,metric,goal,defaults}=orbit;
const concert=await csv('concert-40.csv'), database=await csv('db-4.csv');
const sides={fifo:'A',dedicated:'B',otp_first:'C'};
for(const [n,side,count,miss1,max1,,miss0,max0,,goals] of concert){
  const r=calculate('concert',{...defaults('concert'),count:Number(n)});
  const rows=r[sides[side]], bg=metric(rows,0), focus=metric(rows,1);
  a.deepEqual([focus.misses,focus.max,bg.misses,bg.max],[Number(miss1),max1===""?null:Number(max1),Number(miss0),max0===""?null:Number(max0)],n+' '+side);
  a.equal(r.rows.filter(x=>x.flow===1).length,Number(count));
  a.equal(goal('concert',rows).every(g=>!g.exceeded),goals==='yes');
}
const sameServiceTime=database.filter(row=>row[1]==='500');
for(const [n,bs,q,ps,cap,policy,p,b,goals] of sameServiceTime){
  const split=policy==='shared'?2:Number(policy.match(/^pay(\d+)/)[1]);
  a.deepEqual([Number(bs),Number(ps),Number(cap)],[500,100,4]);
  const r=calculate('handoff',{...defaults('handoff'),count:Number(n),payments:Number(q),split});
  const rows=policy==='shared'?r.A:r.B;
  a.deepEqual([metric(rows,1).max,metric(rows,0).max],[Number(p),Number(b)]);
  a.equal(goal('handoff',rows).every(g=>!g.exceeded),goals==='yes');
}
console.log(JSON.stringify({concertDesigns:concert.length,dbAllocations:sameServiceTime.length,dbRowsOutsideModel:database.length-sameServiceTime.length,result:'pass'},null,2));
