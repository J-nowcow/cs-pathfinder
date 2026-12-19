import { chromium } from 'playwright';
import { strict as assert } from 'node:assert';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { orbit } from '../load.mjs';

const url=process.env.ORBIT_URL??'http://127.0.0.1:57177/orbit/paths';
const evidence=process.env.ORBIT_EVIDENCE??await mkdtemp(join(tmpdir(),'orbit-architecture-'));
const originalFile=process.env.ORBIT_REFERENCE_SITUATION;
const viewports=[[320,780,1],[390,844,2],[590,850,1],[591,850,1],[650,850,1],[850,902,2],[1024,900,1],[1440,900,1]];
const cases=['concert','database','cache','handoff','payment'];
const browser=await chromium.launch({channel:process.env.ORBIT_CHROME??'chrome'});
const context=await browser.newContext({viewport:{width:850,height:902},deviceScaleFactor:2});
const page=await context.newPage();
const errors=[];
const bounds=[];
const routes=[];
const action=(page,name,attrs='')=>page.locator('[data-do="'+name+'"]'+attrs).first();
const svg=page=>page.locator('.arch-svg:visible');
const node=(page,id)=>svg(page).locator('[data-arch-id="'+id+'"]');
const seek=(page,time)=>page.locator('#time').fill(String(time));
const design=(page,side)=>action(page,'side','[data-side="'+side+'"]').click();
const clickNode=(page,id)=>node(page,id).press('Enter');
const request=(page,id)=>page.locator('#request').selectOption(id);
const open=async(page,id,base=url)=>{
  await page.goto(base+'#/case/'+id);
  const reveal=action(page,'reveal');
  if(await reveal.count()) await reveal.click();
};
const assertFocus=async(page,id)=>{
  assert.equal(await svg(page).locator('.has-resource[aria-pressed=true]').getAttribute('data-arch-id'),id);
  assert.equal(await page.locator('.arch-inspect h3').innerText(),await node(page,id).locator('.arch-label').textContent());
};
const shot=async(page,name)=>{
  await page.locator('.arch-pane').scrollIntoViewIfNeeded();
  await page.screenshot({path:join(evidence,name+'.png'),animations:'disabled'});
};
await mkdir(evidence,{recursive:true});
page.on('pageerror',e=>errors.push(e.message));
try {
  for(const [width,height,dpr] of viewports){
    const sizing=await browser.newContext({viewport:{width,height},deviceScaleFactor:dpr});
    const screen=await sizing.newPage();
    screen.on('pageerror',e=>errors.push(e.message));
    for(const id of cases){
      await open(screen,id);
      for(const side of id==='concert'?['A','B','C']:['A','B']){
        await design(screen,side);
        const sizes=await svg(screen).evaluate(element=>{
          const diagram=element.getBoundingClientRect();
          return [...element.querySelectorAll('.arch-object')].flatMap(group=>{
            const box=group.querySelector('.arch-block').getBoundingClientRect();
            return [...group.querySelectorAll('text')].map(label=>{
              const r=label.getBoundingClientRect();
              return {label:label.textContent,inside:Math.min(r.left-box.left,box.right-r.right,r.top-box.top,box.bottom-r.bottom),
                canvas:Math.min(r.left-diagram.left,diagram.right-r.right,r.top-diagram.top,diagram.bottom-r.bottom)};
            });
          });
        });
        for(const size of sizes) assert.ok(size.inside>=1&&size.canvas>=1,JSON.stringify({width,id,side,...size}));
        assert.equal(await screen.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
        bounds.push({width,dpr,id,side,labels:sizes.length,minNode:Math.min(...sizes.map(s=>s.inside)),
          minSVG:Math.min(...sizes.map(s=>s.canvas)),end:sizes.at(-1)});
        if(width===850&&side==='B'&&id==='handoff') await shot(screen,'handoff-endpoint-850');
        if(width===320&&side==='B'&&id==='handoff') await shot(screen,'handoff-endpoint-320');
      }
    }
    await sizing.close();
  }

  await page.setViewportSize({width:850,height:902});
  await open(page,'database');
  await request(page,'F2-0001');
  await seek(page,520);
  const setup=await page.evaluate(()=>history.state.lab);
  assert.deepEqual(setup.p,{count:9,capacity:3,deadline:1250});
  assert.equal(setup.stage,null);
  await assertFocus(page,'db');
  await design(page,'B');
  await assertFocus(page,'lookup');
  const auto=await page.locator('.arch-selected').innerText();
  assert.match(auto,/상담 조회 1 · 선택한 지점에서 처리 중/);
  assert.match(await node(page,'lookup').locator('.arch-stat').textContent(),/1\/1자리 사용/);
  assert.equal(await page.locator('#request').inputValue(),'F2-0001');
  assert.equal(await page.locator('#clock').innerText(),'0.520초');
  assert.equal(await page.evaluate(()=>history.state.lab.stage),null);
  await shot(page,'database-path-850');
  routes.push({caseId:'database',request:'F2-0001',time:520,auto});
  await clickNode(page,'db');
  await seek(page,530);
  await assertFocus(page,'db');
  const manual=await page.locator('.arch-selected').innerText();
  assert.match(manual,/다른 단계에 있음/);
  await design(page,'A');
  await assertFocus(page,'db');
  await design(page,'B');
  await assertFocus(page,'db');
  await page.reload();
  await assertFocus(page,'db');
  await shot(page,'database-explicit-850');
  await clickNode(page,'lookup');
  await design(page,'A');
  await assertFocus(page,'db');
  await request(page,'F1-0001');
  await design(page,'B');
  await assertFocus(page,'lookup');
  await page.evaluate(()=>{
    const legacy={...history.state,archNode:'db',lab:{...history.state.lab,request:'F2-0001',time:520,stage:null}};
    delete legacy.archFocus;
    history.replaceState(legacy,'');
  });
  await page.reload();
  await assertFocus(page,'lookup');
  routes.push({manual,manualReload:true,manualUnavailableThenRestored:true,legacyHistory:true});

  const branchChecks=[
    ['concert','F1-0001','sms'],['concert','F2-0001','otp'],
    ['database','F1-0001','db'],['database','F2-0001','lookup'],
    ['handoff','F1-0001','batch'],['handoff','F2-0001','pay'],
    ['cache','F1-0001','cache'],['cache','F1-0001','origin'],['cache','F1-0002','join'],
    ['payment','F1-0001','provider'],['payment','F1-0002','confirm'],
  ];
  for(const id of cases){
    await open(page,id);
    await design(page,'B');
    const result=orbit.calculate(id,orbit.defaults(id));
    for(const [,requestId,resource] of branchChecks.filter(row=>row[0]===id)){
      const row=result.B.find(r=>r.id===requestId);
      const visit=row.visits.find(v=>v.node===resource);
      assert.ok(visit,JSON.stringify({id,requestId,resource}));
      await request(page,requestId);
      await seek(page,visit.enter);
      await assertFocus(page,resource);
      assert.match(await page.locator('.arch-selected').innerText(),/선택한 지점에서 (대기|처리) 중/);
      routes.push({id,request:requestId,resource,time:visit.enter});
    }
  }

  const condition={format:'orbit-situation/1',situation:{caseId:'database',
    p:{count:9,capacity:3,deadline:1250},side:'B',request:'F2-0001',time:520,stage:null,view:'architecture'}};
  const payload={name:'legacy-orbit-situation.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(condition))};
  const local=await browser.newContext({offline:true,viewport:{width:390,height:844}});
  const offline=await local.newPage();
  const network=[];
  offline.on('pageerror',e=>errors.push(e.message));
  offline.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url());});
  const file=pathToFileURL(resolve(process.env.ORBIT_HTML??'dist/Orbit.html')).href;
  await offline.goto(file+'#/case/database');
  if(originalFile){
    await offline.locator('#import').setInputFiles(originalFile);
    assert.equal(await offline.locator('#request').inputValue(),'F2-0001');
    assert.equal(await offline.locator('#clock').innerText(),'1.599초');
    await assertFocus(offline,'db');
  }
  await offline.locator('#import').setInputFiles(payload);
  await assertFocus(offline,'lookup');
  assert.equal(await offline.locator('#clock').innerText(),'0.520초');
  assert.deepEqual(await offline.evaluate(()=>history.state.lab.p),condition.situation.p);
  assert.equal(await offline.evaluate(()=>history.state.lab.stage),null);
  await shot(offline,'database-path-offline-390');
  assert.deepEqual(network,[]);
  assert.deepEqual(errors,[]);
  await writeFile(join(evidence,'architecture-checks.json'),JSON.stringify({url,chrome:browser.version(),bounds,routes,
    files:{original:originalFile??null,localV1Offline:true},network,errors},null,2)+'\n');
  console.log(bounds.length+' diagram variants, '+branchChecks.length+' model branch checks, and saved conditions passed in Chrome '+browser.version());
} finally {
  await browser.close();
}
