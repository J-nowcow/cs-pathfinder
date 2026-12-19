import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const root = process.env.ORBIT_PRACTICE_URL ?? 'http://127.0.0.1:58746/Orbit-Practice.html';
const localFile = pathToFileURL(process.env.ORBIT_HTML ?? new URL('../dist/Orbit-Practice.html', import.meta.url).pathname).href;
const dir = process.env.ORBIT_EVIDENCE ?? await mkdtemp(join(tmpdir(), 'orbit-entry-scenes-'));
await mkdir(dir, { recursive: true });
const profile = await mkdtemp(join(tmpdir(), 'orbit-entry-chrome-'));
const sections = ['오늘', '사건', '실전', '원리', '질문', '내 지도'];
const reading = JSON.parse(await readFile(new URL('../src/pathfinder-readings.json', import.meta.url), 'utf8'));
const result = { paths: [], nav: [], readings: [], errors: [] };
const primaryWidth = Number(process.env.ORBIT_ENTRY_WIDTH ?? 390);
const pairedWidth = primaryWidth === 390 ? 850 : 390;
const date = { width: primaryWidth, height:primaryWidth === 390 ? 844 : 902 };
const launch = (folder, viewport=date) => chromium.launchPersistentContext(folder, {
  channel: 'chrome', headless: true, viewport, hasTouch:true, timezoneId: 'Asia/Seoul', acceptDownloads: true,
});
const nav = (page, title) => page.getByRole('navigation', { name: '주 메뉴' }).getByRole('link', { name:title, exact:true });
const role = (page, name, kind='button') => page.getByRole(kind, { name, exact:true });
const choice = (page, index) => page.locator('#daily-choice-' + index);
const snap = async (page, name) => {
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.screenshot({ path: join(dir, name + '.png'), animations:'disabled' });
};
const clearErrors = page => { page.setDefaultTimeout(8000); page.on('pageerror', error => result.errors.push(error.message)); };
let context = await launch(profile);
try {
  let page = context.pages()[0];
  clearErrors(page);
  for (const width of [320, 390, 850, 1440]) {
    await page.setViewportSize({ width, height:width < 500 ? 844 : 902 });
    await page.goto(root);
    await page.locator('#px-title').waitFor();
    assert.deepEqual(await page.locator('nav[aria-label="주 메뉴"] a').allInnerTexts(), sections);
    assert.equal(await nav(page,'실전').getAttribute('aria-current'), 'page');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    result.nav.push({ width, active:'실전', startsInInvestigation:true });
    await snap(page, width+'-첫-실전');
  }
  await page.setViewportSize(date);
  await nav(page,'오늘').tap();
  await page.locator('#daily-observation-1').click();
  await page.locator('#daily-clue-1').click();
  await choice(page, 0).check();
  const incident = await page.locator('h1').innerText();
  await page.goto(root+'#/indexed/'+reading[0].id);
  await context.close();
  context = await launch(profile);
  page = context.pages()[0];
  clearErrors(page);
  await page.goto(root);
  await page.locator('.orbit-resume').waitFor();
  assert.match(await page.locator('.orbit-resume').innerText(), new RegExp(incident.replace(/[?]/g,'\\?')));
  await snap(page,primaryWidth+'-재시작과-이어서');
  await page.locator('.orbit-resume').tap();
  assert.equal(await page.locator('h1').innerText(), incident);
  assert.equal(await choice(page,0).isChecked(), true);
  assert.equal(await page.locator('#daily-clue-1').getAttribute('aria-pressed'),'true');
  await page.goto(root+'?view=records');
  await page.locator('.orbit-progress li', {hasText:incident}).waitFor();
  assert.equal(await page.locator('.orbit-progress li').count(), 1);
  assert.equal(await nav(page,'내 지도').getAttribute('aria-current'), 'page');
  await snap(page,primaryWidth+'-내-지도에-남은-초안');
  result.paths.push({ path:'재시작과 지도', incident, lastChanged:true, evidence:1, choice:0, bareVisitIgnored:true });

  await nav(page,'사건').press('Enter');
  await page.locator('#daily-search').fill('20');
  const originalRows = await page.locator('#daily-list li > a:first-child').allTextContents();
  assert.equal(originalRows.length,2);
  await page.locator('#daily-group').selectOption({ label:'쿼리와 인덱스' });
  await page.locator('#daily-filter').selectOption('unplayed');
  const scroll = await page.locator('#daily-case-02-06').evaluate(el => {
    el.focus(); window.scrollTo(0, document.documentElement.scrollHeight); return scrollY;
  });
  const searchValue = await page.locator('#daily-group').inputValue();
  await page.keyboard.press('Enter');
  await page.locator('#daily-practice').waitFor();
  assert.equal(await nav(page,'사건').getAttribute('aria-current'),'page');
  await role(page,'← 검색 결과로','link').press('Enter');
  assert.equal(await page.locator('#daily-search').inputValue(),'20');
  assert.equal(await page.locator('#daily-group').inputValue(), searchValue);
  assert.equal(await page.locator('#daily-filter').inputValue(),'unplayed');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'daily-case-02-06');
  assert.equal(await page.evaluate(()=>scrollY),scroll);
  await page.locator('#daily-group').selectOption('');
  assert.deepEqual(await page.locator('#daily-list li > a:first-child').allTextContents(),originalRows);
  await page.locator('#daily-case-02-06').tap();
  await nav(page,'사건').tap();
  assert.equal(await page.locator('#daily-search').inputValue(),'20');
  await snap(page,primaryWidth+'-복원된-검색');
  await page.locator('#daily-practice-02-06').press('Enter');
  await page.locator('#px-order-sql').waitFor();
  assert.equal(await nav(page,'실전').getAttribute('aria-current'),'page');
  await role(page,'← 검색 결과로','link').press('Enter');
  assert.equal(await page.locator('#daily-search').inputValue(),'20');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'daily-practice-02-06');
  assert.match(await page.locator('.daily-result-count').innerText(), /2건/);
  await page.locator('#daily-search').fill('');
  const long = page.locator('#daily-case-14-08');
  const deep = await long.evaluate(el=>{
    el.scrollIntoView({block:'center'});
    el.focus({preventScroll:true});
    return scrollY;
  });
  assert.ok(deep>2*date.height, String(deep));
  await page.keyboard.press('Enter');
  await page.goBack();
  assert.equal(await page.evaluate(()=>document.activeElement.id),'daily-case-14-08');
  assert.equal(await page.evaluate(()=>scrollY),deep);
  await page.keyboard.press('Enter');
  await role(page,'← 검색 결과로','link').press('Enter');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'daily-case-14-08');
  assert.equal(await page.evaluate(()=>scrollY),deep);
  await snap(page,primaryWidth+'-긴-검색-행과-초점-복귀');
  result.paths.push({ path:'사건 검색 복귀', deepScroll:deep, browserBack:true, inPageBack:true, matched:originalRows.length, term:'20', field:searchValue, filter:'unplayed', restoredY:scroll, focus:'daily-case-02-06', practiceRoundTrip:true });

  await page.goto(root+'#/first');
  await page.locator('[data-shift="inspect"][data-value="sms"]').press('Enter');
  await role(page,'발송 방식 바꾸기').press('Enter');
  const bounds = await page.locator('[data-shift="policy"]').evaluateAll(nodes => nodes.map(node=>[node.getBoundingClientRect().top,node.getBoundingClientRect().bottom]));
  assert.ok(bounds.length===3 && bounds.every(([top,bottom])=>top>=0 && bottom<=date.height), JSON.stringify(bounds));
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.value),'A');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await snap(page,primaryWidth+'-발송-방식-세-가지');
  await page.locator('[data-shift="run"]').press('Enter');
  await page.getByText(/2\.560초/).first().waitFor();
  assert.match(await page.locator('.shift-decide').innerText(),/7건/);
  result.paths.push({ path:'발송 방식', viewport:primaryWidth, visibleOptions:bounds.length, keyboard:true, otpSeconds:2.560, alertsOver:7 });

  await page.setViewportSize({width:pairedWidth,height:pairedWidth === 850 ? 902 : 844});
  await page.goto(root+'#/daily/02-06');
  await page.locator('#daily-observation-2').click();
  await page.locator('#daily-clue-2').click();
  await role(page,'주문을 먼저 20개로 제한한다','radio').check();
  await role(page,'판단 확인').click();
  const table=page.locator('#daily-experiment-result table');
  await table.waitFor();
  assert.deepEqual(await table.locator('tbody tr:last-child td').allTextContents(),['3개','6개']);
  await page.locator('#daily-experiment-value').fill('23');
  assert.deepEqual(await table.locator('tbody tr:last-child td').allTextContents(),['6개','6개']);
  await page.locator('#daily-order-sql').press('Enter');
  await page.locator('.orbit-sql').waitFor();
  const sqlBefore=await page.locator('.osl-editor').inputValue();
  await role(page,'주문 먼저 조회 실행').press('Enter');
  await page.locator('.osl-pages [data-page="0"]').filter({hasText:'주문 20건'}).waitFor();
  assert.equal(await page.locator('.osl-editor').inputValue(),sqlBefore);
  assert.equal(await page.locator('.osl-ai-original').isVisible(),false);
  await snap(page,pairedWidth+'-SQLite-첫-쪽-실제-20건');
  await page.keyboard.press('Escape');
  await page.locator('.orbit-sql').waitFor({state:'detached'});
  assert.equal(await page.locator('#daily-experiment-value').inputValue(),'23');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'daily-order-sql');
  result.paths.push({ path:'주문 3건과 실제 SQLite', viewport:pairedWidth, before:[3,6], from23:[6,6], actualCards:20, sqlDraftUnchanged:true, focus:'daily-order-sql' });

  await page.locator('#daily-pair summary').click();
  const origin = page.locator('[data-daily="pair-resource"]');
  const before = await origin.evaluate(el=>{el.focus(); el.scrollIntoView({block:'center'});return scrollY;});
  await origin.press('Enter');
  await page.getByRole('heading',{ name:/N\+1/ }).waitFor();
  assert.match(await page.locator('.pathfinder-local').innerText(), /주문 수, 결과 행 수, 쿼리 횟수/);
  await page.getByText('예시 답 확인',{exact:true}).click();
  await page.getByText(/두 번이에요/).waitFor();
  await snap(page,pairedWidth+'-주문-N플러스1-별도-예시');
  let followed=0;
  while(await page.locator('.related-questions[aria-label]').count()===0 && await page.locator('.related-questions').count()){
    await page.locator('.related-questions a').press('Enter');
    followed++;
    assert.ok(followed<15);
  }
  assert.ok(followed>=2);
  await page.locator('[data-do="daily-return"]').press('Enter');
  assert.equal(await page.locator('#daily-experiment-value').inputValue(),'23');
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.daily),'pair-resource');
  assert.ok(Math.abs(await page.evaluate(()=>scrollY)-before)<=2);
  await snap(page,pairedWidth+'-질문-왕복-후-23행');
  result.paths.push({ path:'오프라인 해설과 원래 판단', viewport:pairedWidth, followed, restored:23, focus:'pair-resource' });

  const block = await launch(await mkdtemp(join(tmpdir(),'orbit-entry-offline-')), {width:850,height:902});
  try {
    let external=0;
    await block.route('http*/**', route=>{external++;return route.abort();});
    const offline=block.pages()[0];
    clearErrors(offline);
    for(const row of reading){
      await offline.goto(localFile+'#/indexed/'+row.id);
      await offline.getByRole('heading',{name:row.title,exact:true}).waitFor();
      assert.ok(await offline.locator('.pathfinder-local p').filter({hasText:row.example}).isVisible());
      const answer=offline.locator('.pathfinder-local details p');
      assert.equal(await answer.isVisible(),false);
      await offline.locator('.pathfinder-local summary').press('Enter');
      assert.equal(await answer.isVisible(),true);
      assert.equal(await answer.textContent(),row.check);
      assert.equal(await offline.locator('.pathfinder-local a[target="_blank"]').getAttribute('href'),row.url);
      result.readings.push(row.id);
    }
    await offline.goto(localFile+'#/daily/02-06/sql');
    await role(offline,'주문 먼저 조회 실행').press('Enter');
    await offline.locator('.osl-pages [data-page="0"]').filter({hasText:'주문 20건'}).waitFor();
    assert.equal(external,0);
    result.offline={ answers:reading.length, cardCount:20, requestedNetwork:external };
  } finally { await block.close(); }

  await page.goto(root+'?case=06-11');
  await page.locator('#plan-attempts').fill('2');
  await page.locator('.px-note summary').click();
  await page.locator('#px-note').fill('검증용으로 적은 내 근거');
  await nav(page,'내 지도').press('Enter');
  await page.locator('.orbit-progress li').filter({hasText:'요금 조회의 응답 시한'}).waitFor();
  assert.deepEqual(await page.locator('.orbit-progress li > a small').allTextContents(),['실전','사건','사건']);
  const exportTrail = async () => {
    const [file] = await Promise.all([page.waitForEvent('download'),role(page,'기록 내보내기').click()]);
    return JSON.parse(await readFile(await file.path(),'utf8'));
  };
  const original = await exportTrail();
  const throwaway = JSON.parse(JSON.stringify(original));
  throwaway.sessions.find(row=>row.caseId==='06-11').stages[0].unknownPaste = 'QA-UNKNOWN-PASTE';
  throwaway.daily['draft.01-01'].unknownSql = 'QA-UNKNOWN-SQL';
  throwaway.daily['draft.01-01'].updated = 1;
  throwaway.daily['draft.01-01'].choice = 2;
  const importTrail = data => page.locator('#import').setInputFiles({
    name:'Orbit.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data)),
  });
  await page.locator('#import').setInputFiles([]);
  assert.deepEqual(await exportTrail(),original);
  await importTrail(throwaway);
  await page.getByRole('status').filter({hasText:'이미 가진 기록이에요.'}).waitFor();
  const clean=await exportTrail();
  assert.doesNotMatch(JSON.stringify(clean),/QA-UNKNOWN|WITH page_orders/);
  assert.equal(clean.daily['draft.01-01'].choice,0);
  assert.deepEqual(clean.sessions,original.sessions);
  const divergent = JSON.parse(JSON.stringify(original));
  divergent.sessions.find(row=>row.caseId==='06-11').stages[0].note='충돌하는 다른 근거';
  await importTrail(divergent);
  await page.getByRole('status').filter({hasText:/같은 실전 ID/}).waitFor();
  assert.deepEqual((await exportTrail()).sessions,original.sessions);
  result.archive={ oldDraftChoice:0, olderImportIgnored:true, unknownSqlAndPasteDropped:true, duplicateIdempotent:true,
    conflictKeptOriginal:true, emptyFileChoiceKeptOriginal:true };
  await snap(page,primaryWidth+'-사건과-실전-한-지도');

  assert.deepEqual(result.errors,[]);
  console.log(result.paths.length+' paths, '+result.readings.length+' offline explanations; '+result.nav.length+' sizes');
} finally {
  await writeFile(join(dir,primaryWidth === 390?'5차-Chrome-관측.json':'5차-Chrome-관측-850부터.json'),JSON.stringify(result,null,2)+'\n');
  await context.close();
}
