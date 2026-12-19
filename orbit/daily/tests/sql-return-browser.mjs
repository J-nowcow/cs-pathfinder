import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const [file,out] = process.argv.slice(2);
const address=pathToFileURL(file).href;
const scenes=join(out,'화면');
await mkdir(scenes,{recursive:true});
const profile=await mkdtemp(join(tmpdir(),'orbit-sql-return-'));
const context=await chromium.launchPersistentContext(profile,{channel:'chrome',acceptDownloads:true});
await context.setOffline(true);
await context.addInitScript(()=>{
  const NativeWorker=window.Worker;
  window.sqlRequests=0;
  window.Worker=class extends EventTarget {
    constructor(...args) {
      super();
      this.inner=new NativeWorker(...args);
      this.inner.onmessage=event=>{
        const deliver=()=>this.dispatchEvent(new MessageEvent('message',{data:event.data}));
        if (event.data.results && window.holdSqlReply) window.releaseSqlReply=deliver;
        else deliver();
      };
      this.inner.onerror=()=>this.dispatchEvent(new Event('error'));
      this.addEventListener('message',event=>this.onmessage?.(event));
      this.addEventListener('error',event=>this.onerror?.(event));
    }
    postMessage(data) { window.sqlRequests++; this.inner.postMessage(data); }
    terminate() { this.inner.terminate(); }
  };
});
const result=[];
const errors=[];
const sql=p=>p.locator('dialog.orbit-sql');
const heading=p=>sql(p).locator('.osl-output h3');
const previous=p=>sql(p).locator('.osl-previous');
const edit=p=>sql(p).locator('.osl-editor');
const ledger=p=>sql(p).locator('.osl-condition');
const count=p=>p.evaluate(()=>window.sqlRequests);
const open=p=>p.locator('#daily-order-sql').press('Enter');
const close=async p=>{
  await sql(p).locator('[data-close]').press('Enter');
  await sql(p).waitFor({state:'hidden'});
  await p.locator('#daily-order-sql').waitFor();
};
const scene=(p,name)=>p.screenshot({path:join(scenes,name+'.png'),animations:'disabled'});
try {
  for(const width of [320,390,850]){
    const p=await context.newPage();
    await p.setViewportSize({width,height:width===850?902:844});
    p.setDefaultTimeout(9000);
    p.on('pageerror',e=>errors.push(e.message));
    await p.goto(address+'#/daily/02-06');
    // Reach the SQL link from the original comparison with keyboard actions only at 320 px.
    if(await p.locator('#daily-result').count()===0){
      await p.locator('#daily-observation-0').press('Enter');
      await p.locator('#daily-clue-0').press('Enter');
      await p.locator('#daily-choice-0').press('Space');
      await p.locator('#daily-submit').press('Enter');
    }
    await p.locator('#daily-experiment-value').fill('23');
    await open(p);
    assert.equal(await count(p),0);
    assert.equal(await heading(p).count(),0);
    if(width===320) {
      const firstQuery=await edit(p).inputValue();
      await edit(p).focus();
      await p.keyboard.press('Control+Enter');
      await heading(p).waitFor();
      assert.equal(await heading(p).innerText(),'1쪽 · 20행, 주문 3건');
      assert.equal(await edit(p).inputValue(),firstQuery);
      await heading(p).evaluate(el=>el.scrollIntoView({block:'center'}));
      await scene(p,'320-SQL-키보드-첫-실행');
      await p.keyboard.press('Escape');
      await sql(p).waitFor({state:'hidden'});
      assert.equal(await p.locator('#daily-experiment-value').inputValue(),'23');
      assert.equal(await p.evaluate(()=>document.activeElement.id),'daily-order-sql');
      result.push({width,keyboard:true,originalRows:23,baseline:'20행, 주문 3건',focus:'daily-order-sql'});
      await p.close();
      continue;
    }
    const draft=await edit(p).inputValue();
    await sql(p).locator('[data-orders-first]').click();
    await heading(p).waitFor();
    const one=await heading(p).innerText();
    assert.equal(one,'1쪽 · 94행, 주문 20건');
    assert.match(await sql(p).locator('.osl-whose strong').innerText(),/주문 먼저 조회 · 다품목/);
    assert.equal(await edit(p).inputValue(),draft);
    assert.equal(await count(p),1);
    await close(p);
    assert.equal(await p.locator('#daily-experiment-value').inputValue(),'23');
    assert.equal(await p.evaluate(()=>document.activeElement.id),'daily-order-sql');
    await open(p);
    assert.equal(await heading(p).innerText(),one);
    assert.equal(await count(p),1);
    await heading(p).evaluate(el=>el.scrollIntoView({block:'center'}));
    await scene(p,width+'-SQL-재진입-94행-20건');
    await sql(p).locator('[data-page="1"]').click();
    const two=await heading(p).innerText();
    await close(p);
    await open(p);
    assert.equal(await heading(p).innerText(),two);
    assert.equal(await sql(p).locator('[data-page="1"]').getAttribute('aria-pressed'),'true');
    assert.equal(await count(p),1);

    await edit(p).fill(draft+'\n-- SQL_ROUND6_SYNTHETIC');
    await previous(p).waitFor();
    assert.match(await previous(p).innerText(),/이전 검산.*주문 먼저 조회.*다품목.*2쪽/s);
    assert.equal(await heading(p).count(),0);
    await ledger(p).selectOption('4');
    assert.equal(await heading(p).count(),0);
    assert.equal(await ledger(p).inputValue(),'4');
    assert.match(await previous(p).innerText(),/다품목/);
    await previous(p).evaluate(el=>el.scrollIntoView({block:'center'}));
    await scene(p,width+'-SQL-다른-원장과-이전-검산');

    await p.evaluate(()=>window.holdSqlReply=true);
    await sql(p).locator('[data-orders-first]').click();
    await p.waitForFunction(()=>typeof window.releaseSqlReply==='function');
    await close(p);
    await open(p);
    await p.evaluate(()=>{window.holdSqlReply=false;window.releaseSqlReply();});
    assert.equal(await ledger(p).inputValue(),'4');
    assert.equal(await heading(p).count(),0);
    assert.match(await previous(p).innerText(),/다품목.*2쪽/);
    await sql(p).locator('[data-orders-first]').click();
    await heading(p).waitFor();
    const cancelled=await heading(p).innerText();
    assert.notEqual(cancelled,one);
    assert.match(await sql(p).locator('.osl-whose strong').innerText(),/20번 주문 취소/);

    // The prior browser tab has its own in-memory result and run counter.
    const another=await context.newPage();
    await another.goto(address+'#/daily/02-06/sql');
    await sql(another).waitFor();
    assert.equal(await heading(another).count(),0);
    assert.equal(await count(another),0);
    await another.close();
    await sql(p).locator('[data-example]').click();
    assert.equal(await edit(p).inputValue(),draft);
    assert.equal(await count(p),3);
    await close(p);
    assert.equal(await p.locator('#daily-experiment-value').inputValue(),'23');
    await p.locator('nav[aria-label="주 메뉴"] a[data-nav="map"]').press('Enter');
    const [download]=await Promise.all([
      p.waitForEvent('download'),
      p.getByRole('button',{name:'기록 내보내기'}).click(),
    ]);
    assert.doesNotMatch(await readFile(await download.path(),'utf8'),/SQL_ROUND6_SYNTHETIC|order_items|sqlite|osl-output/i);
    result.push({width,one,two,originalRows:23,noAutomaticRun:true,cancelledLedger:cancelled,staleKeptSeparate:true,lateReplyIgnored:true,tabIsolated:true,absentFromDefaultExport:true});
    await p.close();
  }
  assert.deepEqual(errors,[]);
  await writeFile(join(out,'SQLite-재진입-Chrome.json'),JSON.stringify({offline:true,result,errors},null,2)+'\n');
}finally{await context.close();}
