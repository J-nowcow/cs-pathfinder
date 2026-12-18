import { chromium } from 'playwright';
import { strict as assert } from 'node:assert';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { orbit } from '../load.mjs';

const url=process.env.ORBIT_URL??'http://127.0.0.1:56174/orbit/paths';
const file=process.env.ORBIT_HTML??'dist/Orbit.html';
const evidence=process.env.ORBIT_EVIDENCE??await mkdtemp(join(tmpdir(),'orbit-design-'));
await mkdir(evidence,{recursive:true});
const browser=await chromium.launch({channel:process.env.ORBIT_CHROME??'chrome'});
const errors=[];
const get=(page,action,attrs='')=>page.locator('[data-do="'+action+'"]'+attrs).first();
const open=(page,path)=>page.goto(url+'#/'+path);
const shot=(page,name)=>page.screenshot({path:join(evidence,name+'.png'),animations:'disabled'});
const caseIds=['concert','database','cache','handoff','payment'];
const viewports=[[320,780,1],[390,844,2],[700,850,1],[781,850,1],[850,902,2],[1024,900,1],[1440,900,1]];
const originalArchive=process.env.ORBIT_REFERENCE_MAP;
const watch=async context=>{
  const page=await context.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',e=>{if(e.type()==='error')errors.push(e.text());});
  return page;
};
const overflow=async(page,width,screen)=>{
  assert.equal(await page.locator('h1').count(),1,screen);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,screen+' at '+width+'px');
};
const focused=(page,selector)=>page.waitForFunction(selector=>document.activeElement.matches(selector),selector);
const count=async(page,n)=>assert.equal(await page.locator('#question-count').innerText(),n+'개');

try {
  const context=await browser.newContext({viewport:{width:850,height:902},deviceScaleFactor:2});
  const page=await watch(context);
  await open(page,'questions');
  await count(page,433);
  assert.match(await page.title(),/^질문 · Orbit$/);
  assert.equal(await page.locator('#category option').count(),11);
  assert.equal(await page.locator('nav [aria-current="page"]').innerText(),'질문');
  await page.keyboard.press('Tab');
  await focused(page,'.skip');
  await page.keyboard.press('Enter');
  await focused(page,'main');
  assert.match(page.url(),/#\/questions$/);
  await shot(page,'after-questions-850');
  const rows=page.locator('#index-list [data-indexed]');
  assert.equal(await rows.count(),24);
  const firstId=await rows.first().getAttribute('data-indexed');
  await rows.first().press('Enter');
  const firstPreview=page.locator('#question-preview');
  assert.deepEqual(await firstPreview.locator('.related-questions a').allInnerTexts().then(texts=>texts.map(t=>t.replace(/\s*→$/u,'').trim())),[
    '커넥션 풀을 사용하는 이유는 무엇인가?',
    '커넥션 풀 크기를 CPU 코어 수로 잡는 이유는?',
  ]);
  assert.match(await firstPreview.locator('.source-link').innerText(),/새 탭 · 인터넷 필요/);
  await shot(page,'after-questions-related-850');
  await firstPreview.locator('.related-questions a').first().press('Enter');
  assert.match(await page.locator('h1').innerText(),/커넥션 풀을 사용하는 이유/);
  await get(page,'index-back').press('Enter');
  await focused(page,'[data-indexed="'+firstId+'"]');
  await page.keyboard.press('Escape');
  await focused(page,'[data-indexed="'+firstId+'"]');
  await get(page,'index-more').press('Enter');
  assert.equal(await rows.count(),48);
  const dns=rows.nth(47);
  assert.match(await dns.innerText(),/DNS/);
  const id=await dns.getAttribute('data-indexed');
  const selector='[data-indexed="'+id+'"]';
  await dns.scrollIntoViewIfNeeded();
  const y=await page.evaluate(()=>scrollY);
  await dns.press('Enter');
  assert.equal(await dns.getAttribute('aria-expanded'),'true');
  await focused(page,selector);
  await page.goBack();
  await focused(page,selector);
  assert.equal(await rows.count(),48);
  assert.equal(await page.evaluate(()=>scrollY),y);
  await page.keyboard.press('Tab');
  await focused(page,'[data-do="index-more"]');
  await dns.press('Enter');
  await page.setViewportSize({width:850,height:360});
  const related=page.locator('#question-preview .related-questions a').first();
  await related.press('Enter');
  await get(page,'index-back').press('Enter');
  await focused(page,selector);
  assert.equal(await dns.evaluate(el=>{const r=el.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight;}),true);
  await page.setViewportSize({width:850,height:902});
  await get(page,'index-detail','[data-id="'+id+'"]').click();
  await page.waitForURL('**#/indexed/'+id);
  await get(page,'index-back').press('Enter');
  await focused(page,selector);
  await page.keyboard.press('Escape');
  await focused(page,selector);
  assert.equal(await dns.getAttribute('aria-expanded'),'false');

  const search=page.locator('#question-search');
  await page.locator('#category').selectOption('네트워크');
  await search.fill('DNS');
  await count(page,3);
  await search.evaluate(el=>{
    el.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));
    el.value='ㅎ';
    el.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:true}));
  });
  await count(page,3);
  await search.evaluate(el=>{
    el.value='DNS 조회';
    el.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:'조회'}));
  });
  await count(page,1);
  await rows.first().press('Enter');
  await get(page,'index-detail','[data-id="'+id+'"]').click();
  await page.goBack();
  await focused(page,selector);
  assert.equal(await search.inputValue(),'DNS 조회');
  assert.equal(await page.locator('#category').inputValue(),'네트워크');
  await search.fill('xyznoresult');
  await count(page,0);
  await page.getByText('일치하는 질문이 없어요.').waitFor();
  await get(page,'index-reset').press('Enter');
  await focused(page,'#question-search');
  await count(page,433);
  await page.locator('#experiments').check();
  await count(page,20);
  assert.equal(await rows.count(),20);
  assert.equal(await page.locator('.trial-label').count(),20);
  const linked=rows.filter({hasText:'메시지 큐를 두면 무엇을 얻고 무엇을 잃는가?'});
  const linkedId=await linked.getAttribute('data-indexed');
  await linked.click();
  await shot(page,'after-questions-preview-850');
  await get(page,'index-pin','[data-id="'+linkedId+'"]').click();
  await page.locator('#question-preview').getByText('지도에 남긴 질문').waitFor();
  await get(page,'index-experiment').click();
  assert.equal(await page.locator('#count').inputValue(),'5');
  await get(page,'index-practice-return').click();
  await focused(page,'[data-indexed="'+linkedId+'"]');
  assert.equal(await page.locator('#experiments').isChecked(),true);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#question-preview').count(),0);
  await open(page,'map');
  await page.getByText('질문에서 출발',{exact:true}).waitFor();
  assert.equal(await page.getByText('원리에서 출발',{exact:true}).count(),0);
  await open(page,'questions');

  const standalone=await watch(context);
  await open(standalone,'indexed/'+linkedId);
  await get(standalone,'index-experiment').waitFor();
  await shot(standalone,'after-question-detail-850');
  const labLink=page.locator('.lab-link');
  assert.equal(await labLink.getAttribute('target'),'_blank');
  assert.match(await labLink.getAttribute('aria-label'),/별도 실험을 새 탭/);
  const harborUrl='http://127.0.0.1:55493/orbit/lab#collision';
  assert.equal(await labLink.getAttribute('href'),harborUrl);
  await context.route('http://127.0.0.1:55493/orbit/lab',route=>route.fulfill({body:'Harbor navigation test'}));
  const popupEvent=context.waitForEvent('page');
  const listUrl=page.url();
  await labLink.click();
  const popup=await popupEvent;
  await popup.waitForURL(harborUrl);
  assert.equal(await popup.evaluate(()=>window.opener===null),true);
  assert.equal(page.url(),listUrl);
  await popup.close();

  for(const [width,height,dpr] of viewports){
    const narrow=await browser.newContext({viewport:{width,height},deviceScaleFactor:dpr,hasTouch:width<600,isMobile:width<600});
    const check=await watch(narrow);
    for(const path of ['questions','cases','library/isolation','map',...caseIds.map(id=>'case/'+id)]){
      await open(check,path);
      await overflow(check,width,path);
      if(width===850&&['cases','library/isolation','map','case/concert','case/database'].includes(path))
        await shot(check,'after-'+path.replace('/','-')+'-850');
      if(path.startsWith('case/')){
        await get(check,'reveal').click();
        await overflow(check,width,path+' comparison');
        if(path.endsWith('handoff')) {
          await get(check,'allocations').click();
          await overflow(check,width,path+' allocations');
        }
      }
    }
    if(width===320){
      await open(check,'questions');
      await check.locator('#experiments').check();
      await check.locator('#index-list [data-indexed]').first().tap();
      await overflow(check,width,'question preview');
      await shot(check,'after-questions-preview-320');
    }
    await narrow.close();
  }

  const checked=await browser.newContext({viewport:{width:850,height:902},deviceScaleFactor:2,reducedMotion:'reduce'});
  const experiment=await watch(checked);
  const {calculate, defaults}=orbit;
  const checks=[];
  for(const id of caseIds){
    await open(experiment,'case/'+id);
    const request=await experiment.locator('#request').inputValue();
    const time=await experiment.locator('#time').inputValue();
    assert.equal(await experiment.locator('.request-comparison').count(),0);
    assert.equal(await get(experiment,'side').count(),0);
    await get(experiment,'reveal').click();
    const architectureNode=experiment.locator('.arch-wide [data-arch-id="sms"]');
    const structureY=id==='concert'?(await architectureNode.boundingBox()).y:null;
    const side=id==='concert'?'C':'B';
    await get(experiment,'side','[data-side="'+side+'"]').click();
    assert.equal(await experiment.locator('#request').inputValue(),request);
    assert.equal(await experiment.locator('#time').inputValue(),time);
    const architectureShiftCssPx=id==='concert'?Math.abs((await architectureNode.boundingBox()).y-structureY):null;
    if(id==='concert')assert.ok(architectureShiftCssPx<1);
    const model=calculate(id,defaults(id));
    const before=model.A.find(r=>r.id===request);
    const after=model[side].find(r=>r.id===request);
    const compare=await experiment.locator('.request-comparison').innerText();
    for(const result of [before,after]){
      const duration=((result.end-result.at)/1000).toFixed(3);
      assert.ok(compare.includes(duration+'초'),id+' duration '+duration);
      if(result.outcome!=='done')assert.ok(compare.includes('기한 초과'));
    }
    const delta=(after.end-after.at)-(before.end-before.at);
    if(before.outcome==='done'&&after.outcome==='done')
      assert.match(compare,delta===0?/소요 시간 같음/:new RegExp((Math.abs(delta)/1000).toFixed(3)+'초 '+(delta<0?'단축':'증가')));
    else assert.doesNotMatch(compare,/단축|증가/);
    checks.push({id,request,time,fromMs:before.end-before.at,toMs:after.end-after.at,outcomes:[before.outcome,after.outcome],
      deltaMs:before.outcome==='done'&&after.outcome==='done'?delta:null,architectureShiftCssPx});
    if(id==='concert')await shot(experiment,'after-concert-same-request-850');
    await get(experiment,'comparison-return').click();
    assert.equal(await get(experiment,'side','[data-side="A"]').getAttribute('aria-pressed'),'true');
    assert.equal(await experiment.locator('#request').inputValue(),request);
  }
  await experiment.locator('#request').selectOption('F1-0012');
  await experiment.locator('#count').fill('1');
  await experiment.locator('#count').press('Tab');
  await experiment.getByText('선택한 요청이 현재 조건에 없어요.',{exact:false}).waitFor();
  assert.notEqual(await experiment.locator('#request').inputValue(),'F1-0012');
  await checked.close();

  const decisions=await browser.newContext({viewport:{width:850,height:902},deviceScaleFactor:2});
  const journal=await watch(decisions);
  const note='내 판단. 알림 18건에서 인증 우선으로 바꿨어요.\n실험 시각은 3.330초였어요.';
  await open(journal,'case/concert');
  await get(journal,'tab','[data-tab="judgment"].primary').click();
  await journal.locator('#prediction').selectOption('A');
  await journal.locator('#reason').fill('두 자리 공유가 유리할 거라고 예상했어요.');
  await get(journal,'save-prediction').click();
  await get(journal,'side','[data-side="C"]').click();
  await get(journal,'tab','[data-tab="judgment"]').click();
  await journal.locator('#choice').selectOption('C');
  await journal.locator('#notes').fill(note);
  await get(journal,'save-decision').click();
  await journal.getByText('판단을 내 지도에 남겼어요.',{exact:true}).waitFor();
  await journal.getByRole('link',{name:'내 지도',exact:true}).click();
  const decision=journal.locator('.decision-records');
  assert.match(await decision.innerText(),/공유 자리에서 인증 우선/);
  assert.equal(await decision.locator('.words').textContent(),note);
  assert.match(await decision.locator('.record-context').innerText(),/앞선 예상 발송 자리 공유/);
  assert.equal(await decision.getByText('앞선 예상',{exact:true}).count(),1);
  const measure=decision.locator('.record-measures > .row');
  assert.match(await measure.nth(0).innerText(),/인증번호 1 소요 시간[\s\S]*인증 우선 2\.070초/);
  assert.match(await measure.nth(1).innerText(),/인증번호 전체 · 완료 건 중 최장[\s\S]*인증 우선 2\.590초/);
  assert.doesNotMatch(await journal.locator('.route-tree').innerText(),/앞선 예상은|공유이었어요/);
  assert.equal(await journal.locator('.graph-node.prediction').count(),1);
  assert.equal(await journal.locator('.graph-node.decision').count(),1);
  const savedTime=await decision.locator('time').innerText();
  await decision.locator('[data-do="restore"]').last().click();
  assert.equal(await journal.locator('#time').inputValue(),'3330');
  assert.equal(await journal.locator('#notes').inputValue(),note);
  await journal.goBack();
  assert.equal(await decision.locator('time').innerText(),savedTime);
  await shot(journal,'after-map-decision-850');
  await decisions.close();

  if(originalArchive){
    const original=JSON.parse(await readFile(originalArchive,'utf8'));
    const old=await watch(await browser.newContext({acceptDownloads:true}));
    await open(old,'map');
    await old.locator('#import').setInputFiles(originalArchive);
    await old.getByText(original.records.length+'건을 가져왔어요.').waitFor();
    const restore=old.locator('.decision-records [data-do="restore"]').last();
    await restore.scrollIntoViewIfNeeded();
    const restoreId=await restore.getAttribute('data-id');
    const restoreY=await old.evaluate(()=>scrollY);
    await restore.press('Enter');
    await old.goBack();
    await focused(old,'[data-journal-record] [data-do="restore"][data-id="'+restoreId+'"]');
    assert.equal(await old.evaluate(()=>scrollY),restoreY);
    const ready=old.waitForEvent('download');
    await get(old,'export').click();
    const download=await ready;
    const exported=JSON.parse(await readFile(await download.path(),'utf8'));
    assert.deepEqual(exported,original);
    await old.locator('#import').setInputFiles(originalArchive);
    await old.getByText('이미 가진 기록이에요.').waitFor();
  }

  const offline=await browser.newContext({offline:true,viewport:{width:390,height:844}});
  const local=await watch(offline);
  const network=[];
  local.on('request',request=>{if(request.url().startsWith('http'))network.push(request.url());});
  await local.goto(pathToFileURL(resolve(file)).href+'#/questions');
  await count(local,433);
  assert.equal(await local.locator('.lab-link').getAttribute('href'),'./Harbor.html#collision');
  await local.locator('#experiments').check();
  await count(local,20);
  await local.locator('#index-list [data-indexed]').first().click();
  await get(local,'index-experiment').click();
  assert.equal(await local.locator('main').getAttribute('data-page'),'case');
  assert.deepEqual(network,[]);
  assert.deepEqual(errors,[]);
  await writeFile(join(evidence,'design-checks.json'),JSON.stringify({url,file,chrome:browser.version(),viewports,checks,network,errors,originalArchivePassed:Boolean(originalArchive)},null,2));
  console.log('Orbit design regression passed at '+evidence);
} finally {
  await browser.close();
}
