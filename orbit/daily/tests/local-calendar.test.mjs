import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import test from 'node:test';

const source=new URL('../src/local-calendar.js',import.meta.url).href;

const boundaries=[
  {zone:'Asia/Seoul', at:'2026-12-31T14:59:59Z', today:'2026-12-31', prior:'2026-12-30', next:'2027-01-01', midnight:'2026-12-31T15:00:00.000Z', recap:'2026년 12월 31일 조사 기록'},
  {zone:'Asia/Dhaka', at:'2027-01-31T17:59:59Z', today:'2027-01-31', prior:'2027-01-30', next:'2027-02-01', midnight:'2027-01-31T18:00:00.000Z', recap:'1월 31일 조사 기록'},
  {zone:'Pacific/Honolulu', at:'2028-03-01T09:59:59Z', today:'2028-02-29', prior:'2028-02-28', next:'2028-03-01', midnight:'2028-03-01T10:00:00.000Z', recap:'2월 29일 조사 기록'},
  {zone:'America/New_York', at:'2027-03-14T05:00:00Z', today:'2027-03-14', prior:'2027-03-13', next:'2027-03-15', midnight:'2027-03-15T04:00:00.000Z', recap:'3월 14일 조사 기록'},
  {zone:'America/New_York', at:'2027-11-07T04:00:00Z', today:'2027-11-07', prior:'2027-11-06', next:'2027-11-08', midnight:'2027-11-08T05:00:00.000Z', recap:'11월 7일 조사 기록'},
];
for (const sample of boundaries) {
  test(sample.zone+' · '+sample.today+' → '+sample.next,()=>{
    const data=execFileSync(process.execPath,['--input-type=module','-e',`
      import * as calendar from ${JSON.stringify(source)};
      const at=new Date(${JSON.stringify(sample.at)});
      const midnight=new Date(calendar.nextLocalMidnight(at));
      const today=calendar.localDay(at);
      const next=calendar.localDay(midnight);
      console.log(JSON.stringify({today,next,midnight,prior:calendar.previousDay(today),afterPrior:calendar.previousDay(next),recap:calendar.recapTitle(+at,midnight),map:calendar.mapTime(+at,midnight)}));
    `],{env:{...process.env,TZ:sample.zone},encoding:'utf8'});
    const {today,prior,next,midnight,afterPrior,recap,map}=JSON.parse(data);
    assert.deepEqual({today,prior,next,midnight,recap},{today:sample.today,prior:sample.prior,next:sample.next,midnight:sample.midnight,recap:sample.recap});
    assert.equal(afterPrior,today);
    assert.match(map,/^어제 · /);
  });
}
