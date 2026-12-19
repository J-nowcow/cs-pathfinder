import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const [file,out]=process.argv.slice(2);
const url=pathToFileURL(file).href+'#/today';
const profile=await mkdtemp(join(tmpdir(),'orbit-day-seoul-'));
const before=new Date('2026-12-31T14:59:30Z'), after=new Date('2026-12-31T15:02:00Z');
const openBrowser=()=>chromium.launchPersistentContext(profile,{channel:'chrome',timezoneId:'Asia/Seoul',viewport:{width:850,height:902}});
let context=await openBrowser();
const snapshots={timeZone:'Asia/Seoul',before,after};
const find=async p=>{
  await p.locator('.daily-observation').first().waitFor();
  return p.evaluate(()=>({caseId:history.state.dailyPin.id,date:history.state.dailyDay,title:document.querySelector('main h1').textContent,
    reason:document.querySelector('.daily-reason')?.textContent,pin:history.state.dailyPin}));
};
try {
  await context.setOffline(true);
  const first=context.pages()[0];
  await first.clock.setFixedTime(before);
  await first.goto(url);
  snapshots.original=await find(first);
  assert.equal(snapshots.original.caseId,'01-01');
  await first.locator('#daily-choice-0').check();
  await first.locator('#daily-submit').click();
  await first.locator('#daily-result').waitFor();
  const second=await context.newPage();
  await second.clock.setFixedTime(after);
  await second.goto(url);
  snapshots.next=await find(second);
  assert.equal(snapshots.next.caseId,'01-02');
  assert.equal(snapshots.next.pin.source,'01-01');
  assert.equal(snapshots.next.date,'2027-01-01');
  assert.match(snapshots.next.reason,/어제.*DB가 한가한데 왜 결제가 밀릴까\?/);
  await second.screenshot({path:join(out,'화면','850-서울-새해-어제-풀이에-이은-추천.png'),animations:'disabled'});
  await first.clock.setFixedTime(after);
  await first.bringToFront();
  await first.evaluate(()=>window.dispatchEvent(new Event('focus')));
  assert.match(await first.evaluate(()=>location.hash),/#\/daily\/01-01$/);
  await first.locator('#daily-result').waitFor();
  await context.close();
  context=await openBrowser();
  await context.setOffline(true);
  const reopened=context.pages()[0];
  await reopened.clock.setFixedTime(after);
  await reopened.goto(url);
  snapshots.afterBrowserRestart=await find(reopened);
  assert.deepEqual(snapshots.afterBrowserRestart,snapshots.next);
  await reopened.goto(url.replace('/today','/daily/01-01'));
  await reopened.locator('#daily-result').waitFor();
  snapshots.directOld={hash:await reopened.evaluate(()=>location.hash),title:await reopened.locator('main h1').innerText()};
  assert.equal(snapshots.directOld.title,snapshots.original.title);
  await writeFile(join(out,'서울-새해-Chrome.json'),JSON.stringify(snapshots,null,2)+'\n');
} finally { await context.close(); }
