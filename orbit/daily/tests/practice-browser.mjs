import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { practiceCases, practiceContext, originalConditions, plans, winningPlans, probeInitial, calculateRun, validPlan } from '../src/practice-model.js';
import { loadManuscripts } from '../tools/daily-manuscripts.mjs';
import { pairId } from '../src/daily-model.js';

const url = process.env.ORBIT_PRACTICE_URL ?? 'http://127.0.0.1:57631/Orbit-Practice.html';
const output = process.env.ORBIT_EVIDENCE;
if (output) await mkdir(output, { recursive: true });
const screenshot = async (page, name) => {
  if (!output) return null;
  const file = join(output, name + '.png');
  await page.screenshot({ path: file, animations: 'disabled' });
  const png = await readFile(file);
  const [width, height] = await page.evaluate(() => [innerWidth, innerHeight]);
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [width, height]);
  return { width, height };
};
const action = (page, name) => page.locator('[data-px="' + name + '"]');
const browser = await chromium.launch({ channel: 'chrome' });
const evidence = [];
const errors = [];
const viewports = [];
let offlineProof;
const seededContext = async (condition, options) => {
  const context = await browser.newContext(options);
  await context.addInitScript(condition => {
    const original = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = values => values instanceof Uint32Array && values.length === 1
      ? (values[0] = condition, values) : original(values);
  }, condition);
  return context;
};
function watch(page) {
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && !message.text().includes('favicon.ico')) errors.push(message.text());
  });
  return page;
}
const current = (page, id) => page.evaluate(id => {
  const bucket = JSON.parse(localStorage.getItem('orbit.practice.v1.case.' + id));
  return bucket.sessions.find(row => row.id === bucket.active);
}, id);
const ready = page => page.locator('main[data-page="practice"] h1').waitFor();
const result = page => page.locator('#px-result-title').waitFor();
const matches = (plan, best) => best.some(winner => JSON.stringify(plan) === JSON.stringify(winner));
const setPlan = async (page, plan) => {
  for (const [key, value] of Object.entries(plan)) {
    const input = page.locator('[data-plan="' + key + '"]');
    if (await input.evaluate(node => node.tagName) === 'SELECT') await input.selectOption(String(value));
    else await input.fill(String(value));
  }
};
const clickRun = async page => {
  await page.getByRole('button', { name: '실행하고 비교' }).click();
  await result(page);
};
const source = (page, i) => page.locator('[data-px="source"][data-i="' + i + '"]');
async function markEvidence(page, incident, condition, alternative = false) {
  const sources = incident.sources(incident.input[condition]);
  const decisive = sources.flatMap((source, i) => source.rows.filter(row => row.decisive).map(row => [i, row.id]));
  const [panel, id] = alternative ? decisive.at(-1) : decisive[0];
  if (await source(page, panel).getAttribute('aria-pressed') !== 'true') await source(page, panel).click();
  await page.locator('[data-row="' + id + '"]').click();
  return id;
}
const fits = async page => {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.ok(await page.locator('#px-run button[type="submit"]').evaluate(node => node.getBoundingClientRect().bottom < innerHeight));
};
const independent = {
  '18-10': [[{start:-2,count:5}, [0,0,60]], [{start:-5,count:5}, [0,0,75]]],
  '09-04': [[{rollout:1}, [1,100,14]], [{rollout:0}, [2,0,12.12]]],
  '05-01': [[{workers:8,contract:0}, [800,0,8]], [{workers:8,contract:1}, [800,0,8]]],
  '01-01': [[{borrow:'early'}, [25,15,15]], [{borrow:'file'}, [10,1180,0]]],
  '06-11': [[{attempts:1}, [120,0,1]], [{attempts:2}, [300,0,2]]],
  '10-04': [[{target:'inventory',gain:100}, [350,250,350]], [{target:'recommendations',gain:100}, [350,350,250]]],
  '14-08': [[{operator:'raw'}, [0,0,4]], [{operator:'strip'}, [0,0,4]]],
  '18-01': [[{hot:100}, [5600,0,360]], [{hot:300}, [8800,0,0]]],
  '04-06': [[{spread:16,merge:0}, [236,4000,884]], [{spread:0,merge:1}, [200,200,900]]],
  '02-06': [[{mode:'orders'}, [0,270,20]], [{mode:'rows'}, [0,48,20]]],
};
const independentFresh = {
  '18-10': [[{start:-3,count:5}, [0,0,65]], [{start:-4,count:5}, [0,0,70]]],
  '09-04': [[{rollout:1}, [0,100,14]], [{rollout:0}, [3,0,11.11]]],
  '05-01': [[{workers:8,contract:0}, [800,0,8]], [{workers:8,contract:1}, [800,0,8]]],
  '01-01': [[{borrow:'early'}, [27,17,17]], [{borrow:'file'}, [10,41,0]]],
  '06-11': [[{attempts:1}, [120,0,1]], [{attempts:2}, [300,0,2]], [{attempts:2}, [300,0,2]], [{attempts:3}, [480,0,3]]],
  '10-04': [[{target:'inventory',gain:40}, [330,330,330]], [{target:'recommendations',gain:40}, [330,330,330]]],
  '14-08': [[{operator:'raw'}, [0,0,4]], [{operator:'strip'}, [0,0,4]]],
  '18-01': [[{hot:200}, [7200,0,360]], [{hot:500}, [12000,0,0]]],
  '04-06': [[{spread:3,merge:1}, [200,800,897]], [{spread:1,merge:1}, [125,250,899]]],
  '02-06': [[{mode:'rows'}, [0,60,20]], [{mode:'orders'}, [0,109,20]]],
};
try {
  for (const incident of practiceCases) {
    const bests = incident.input.map((_, i) => winningPlans(incident, i).plans);
    assert.ok(!bests[0].some(plan => matches(plan, bests[1])));
    for (let condition = 0; condition < originalConditions; condition++) {
      const [best, expected] = independent[incident.id][condition];
      const wrong = plans(incident).find(plan => !matches(plan, bests[condition]));
      const context = await seededContext(condition, { viewport: { width: 850, height: 902 } });
      const page = watch(await context.newPage());
      await page.goto(url + '?case=' + incident.id);
      await ready(page);
      assert.equal(new URL(page.url()).hash, '');
      assert.equal(await page.locator('h1').textContent(), incident.title);
      assert.equal(await page.locator('.px-ai').count(), 0);
      assert.equal(await page.locator('.px-source-row').count(), 0);
      await fits(page);
      await setPlan(page, best);
      await clickRun(page);
      assert.match(await page.locator('.px-result-state').innerText(), /근거를 표시/);
      assert.deepEqual((await current(page, incident.id)).stages[0].runs[0].metrics.mine, expected, incident.id + '/' + condition);
      await action(page, 'ai').click();
      assert.match(await page.locator('#px-ai-title').innerText(), /보기만 본 Gemini/);
      await action(page, 'apply-ai').click();
      await clickRun(page);
      assert.doesNotMatch(await page.locator('.px-result-state').innerText(), /^목표와 근거 확인$/);
      await markEvidence(page, incident, condition, Boolean(condition));
      await setPlan(page, wrong);
      await clickRun(page);
      assert.match(await page.locator('.px-result-state').innerText(), /목표까지 남은 차이/);
      await setPlan(page, best);
      await clickRun(page);
      await page.getByText('목표와 근거 확인', { exact: true }).waitFor();
      const first = await current(page, incident.id);
      assert.equal(first.stages[0].first.hadAI, false);
      assert.equal(first.stages[0].runs[1].hadAI, true);
      assert.deepEqual(first.stages[0].first.plan, best);
      assert.ok(first.stages[0].firstAI.before.at >= first.stages[0].first.at);
      assert.equal(await page.locator('.px-comparison th').last().count(), 1);
      if (!condition) {
        if (incident.id === '18-10') {
          await page.locator('.px-method > summary').click();
          await screenshot(page, '첫-시도-복기');
        }
        await page.locator('.px-boundary-tools summary').click();
        await action(page, 'boundary').click();
        assert.equal(await page.locator('.px-comparison').count(), 2);
        await action(page, 'retry').click();
        await page.getByText('바뀐 현장', { exact: true }).waitFor();
        assert.equal(await page.locator('.px-result .px-comparison').count(), 0);
        if (incident.id === '18-10') await screenshot(page, '바뀐-조건-첫-화면');
        const alternate = independent[incident.id][1][0];
        await markEvidence(page, incident, 1, true);
        if (incident.id === '18-10') {
          await setPlan(page, best);
          await clickRun(page);
          assert.match(await page.locator('#px-quick').innerText(), /90,000건/);
          await screenshot(page, '바뀐-조건-실행-직후');
        }
        await setPlan(page, alternate);
        await clickRun(page);
        await page.getByText('목표와 근거 확인', { exact: true }).waitFor();
        await page.locator('#px-reflection').fill('새 기록을 확인하고 조치를 바꿨어요.');
        await page.reload();
        await ready(page);
        assert.equal(await page.locator('#px-reflection').inputValue(), '새 기록을 확인하고 조치를 바꿨어요.');
        assert.equal(await page.locator('.px-source-row button[aria-pressed="true"]').count(), 1);
        assert.equal((await current(page, incident.id)).stages.length, 2);
      }
      assert.deepEqual(calculateRun(incident, condition, best, probeInitial(incident)),
        calculateRun(incident, condition, best, probeInitial(incident)));
      if (['10-04', '14-08', '04-06'].includes(incident.id) && !condition) {
        await page.evaluate(() => scrollTo(0, 0));
        await screenshot(page, incident.id + '-실행');
      }
      await context.close();
      evidence.push(incident.id + ' 조건 ' + (condition + 1) + ' · 근거 없는 적중, Gemini 실행, 오답 후 회복, ' + (condition ? '대체 근거' : '반례·재도전·새로고침'));
    }
  }
  for (const incident of practiceCases) {
    for (const [choice, [plan, expected]] of independentFresh[incident.id].entries()) {
      const condition = choice + originalConditions;
      const context = await seededContext(choice, { viewport: { width: 850, height: 902 } });
      const page = watch(await context.newPage());
      const original = choice % originalConditions;
      await page.goto(url + '?case=' + incident.id);
      await ready(page);
      await markEvidence(page, incident, original);
      await setPlan(page, independent[incident.id][original][0]);
      await clickRun(page);
      await action(page, 'retry').click();
      const alternate = 1 - original;
      await markEvidence(page, incident, alternate);
      await setPlan(page, independent[incident.id][alternate][0]);
      await clickRun(page);
      const previous = await current(page, incident.id);
      await action(page, 'fresh').click();
      await page.getByText('새 현장 기록', { exact: true }).waitFor();
      assert.equal(await page.locator('#px-result-title').count(), 0);
      assert.equal(await page.locator('.px-prior-results').count(), 0);
      assert.equal(await page.locator('.px-ai').count(), 0);
      const visible = practiceContext(incident, condition);
      assert.equal(await page.locator('h1').textContent(), visible.title);
      assert.match(await page.title(), new RegExp(visible.title));
      assert.equal((await current(page, incident.id)).stages[0].condition, condition);
      assert.ok(matches(plan, winningPlans(incident, condition).plans));
      await markEvidence(page, incident, condition, true);
      if (incident.id === '02-06' && choice === 1) {
        await setPlan(page, { mode: 'rows' });
        await clickRun(page);
        assert.match(await page.locator('#px-quick').innerText(), /상품 13\/14행/);
        await page.getByRole('button', { name: /^3쪽/ }).click();
        await page.locator('.px-graphic summary').click();
        await screenshot(page, '새-기록-02-06-3쪽-잘림');
        await page.getByRole('button', { name: /^1쪽/ }).click();
      }
      await setPlan(page, plan);
      await clickRun(page);
      await page.getByText('목표와 근거 확인', { exact: true }).waitFor();
      assert.deepEqual((await current(page, incident.id)).stages[0].runs.at(-1).metrics.mine, expected);
      assert.equal(await page.locator('.px-prior-results').count(), 1);
      assert.match(await page.locator('.px-prior p').textContent(), /지난 조치/);
      if (incident.id === '14-08') {
        assert.match(await page.locator('#probe-probe').innerText(), /K-73/);
        assert.doesNotMatch(await page.locator('main').innerText(), /A-12/);
      }
      if (incident.id === '10-04') {
        assert.doesNotMatch(await page.locator('main').innerText(), /450ms|응답 \?/);
        await page.getByRole('button', { name: choice ? '추천 호출 개선' : '재고 호출 개선' }).click();
        assert.equal(await page.locator('#plan-target').inputValue(), plan.target);
      }
      if (incident.id === '02-06') {
        await page.getByRole('button', { name: /^3쪽/ }).click();
        assert.doesNotMatch(await page.locator('#px-quick').innerText(), /조치를 바꿨어요/);
        assert.equal(await page.locator('#probe-probe').inputValue(), '2');
        if (await page.locator('.px-graphic details').getAttribute('open') === null) await page.locator('.px-graphic summary').click();
        assert.deepEqual(await page.locator('.px-graphic tbody tr').last().locator('th,td').allInnerTexts(),
          ['48', choice ? '14' : '13', choice ? '14' : '13']);
      }
      if (['10-04','14-08','02-06'].includes(incident.id)) await screenshot(page, '새-기록-' + incident.id + '-' + (choice + 1));
      await page.reload();
      await ready(page);
      await result(page);
      const currentRecord = await current(page, incident.id);
      assert.equal(currentRecord.prior.source, previous.id);
      assert.equal(currentRecord.stages[0].condition, condition);
      const oldRecord = await page.evaluate(({ id, source }) => JSON.parse(localStorage.getItem('orbit.practice.v1.case.' + id))
        .sessions.find(record => record.id === source), { id: incident.id, source: previous.id });
      assert.deepEqual(oldRecord.stages, previous.stages);
      if (incident.id === '14-08' && choice === 0) {
        const download = page.waitForEvent('download');
        await page.getByRole('link', { name: '기록', exact: true }).click();
        await action(page, 'export').click();
        const file = await download;
        const imported = await seededContext(1);
        const check = watch(await imported.newPage());
        await check.goto(url + '?view=records');
        await check.locator('#px-import').setInputFiles(await file.path());
        await check.getByText('실전 2회, 기존 기록 0건을 가져왔어요.').waitFor();
        assert.equal(await action(check, 'resume').count(), 2);
        await action(check, 'resume').filter({ hasText: 'K-73' }).click();
        await result(check);
        assert.equal(await check.locator('h1').textContent(), 'K-73과 K73을 검색하면');
        assert.equal((await current(check, '14-08')).prior.source, previous.id);
        await imported.close();
      }
      await context.close();
      evidence.push(incident.id + ' 새 기록 ' + (choice + 1) + ' · 처음엔 빈 결과 · 비교 후 지난 조치 · 이전 기록 및 새로고침');
    }
  }

  const server = practiceCases[0];
  assert.deepEqual(server.simulate({boot:5}, {start:-2,count:5}).metrics, [90000,90000,60]);
  assert.equal(server.simulate({boot:5}, {start:-2,count:5}).visual.rows.find(row => row[0] === '12:02')[3], 90000);
  assert.equal(server.simulate({boot:2}, server.ai).metrics[2] - server.simulate({boot:2}, {start:-2,count:5}).metrics[2], 15);
  const workers = practiceCases.find(row => row.id === '05-01');
  assert.equal(workers.simulate({limit:700}, {workers:10,contract:0}).metrics[1], 30000);
  assert.equal(workers.simulate({limit:799}, {workers:8,contract:0}).metrics[1], 300);
  const cache = practiceCases.find(row => row.id === '04-06');
  assert.equal(winningPlans(cache, 0).plans.length, 2);
  assert.equal(cache.simulate({keys:4000,repeats:1}, {spread:15,merge:0}).metrics[0], 250);
  const receipts = practiceCases.find(row => row.id === '18-01');
  assert.equal(receipts.simulate({hot:100}, {hot:100}, 101).metrics[2], 360);
  assert.equal(receipts.simulate({hot:100}, {hot:100}, 100).metrics[2], 0);
  const payment = practiceCases.find(row => row.id === '01-01');
  assert.deepEqual(payment.simulate({fileAt:0}, {borrow:'early'}).metrics, payment.simulate({fileAt:0}, {borrow:'file'}).metrics);
  assert.deepEqual(payment.simulate({fileAt:30}, {borrow:'early'}).metrics, [50,40,40]);

  for (const [width, height] of [[1440,900], [850,902], [390,844], [320,780]]) {
    const context = await seededContext(0, { viewport: { width, height } });
    const page = watch(await context.newPage());
    await page.goto(url);
    await ready(page);
    await fits(page);
    const pixels = await screenshot(page, '첫-화면-' + width);
    assert.deepEqual(await page.evaluate(() => [innerWidth, innerHeight]), [width, height]);
    viewports.push({ innerWidth: width, innerHeight: height, capture: pixels });
    await page.keyboard.press('Tab');
    assert.equal(await page.locator('.skip').evaluate(node => document.activeElement === node), true);
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('main').evaluate(node => document.activeElement === node), true);
    await source(page, 0).focus();
    await page.keyboard.press('Enter');
    assert.equal(await source(page, 0).getAttribute('aria-pressed'), 'true');
    await page.locator('[data-row="boot"]').focus();
    await page.keyboard.press('Space');
    assert.equal(await page.locator('[data-row="boot"]').getAttribute('aria-pressed'), 'true');
    const clock = page.locator('#px-clock-start');
    await clock.focus();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    assert.equal(await page.locator('#plan-start').inputValue(), '-2');
    for (let i = 0; i < 5; i++) await action(page, 'count-step').last().click();
    assert.equal(await page.locator('#plan-count').inputValue(), '5');
    await action(page, 'ai').focus();
    await page.keyboard.press('Enter');
    await clickRun(page);
    assert.equal(await page.locator('#px-quick-title').evaluate(node => document.activeElement === node), true);
    assert.ok(await page.locator('#px-quick').evaluate(node => {
      const rect = node.getBoundingClientRect();
      return rect.top >= 0 && rect.bottom <= innerHeight;
    }));
    await screenshot(page, '실행-직후-' + width);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.evaluate(() => scrollTo(0, 0));
    await screenshot(page, '실행-결과-' + width);
    await context.close();
  }
  evidence.push('Chrome 1440×900, 850×902, 390×844, 320×780 · 첫 화면·결과·가로 넘침·키보드');

  const context = await seededContext(0, { acceptDownloads: true });
  const page = watch(await context.newPage());
  const catalog = await loadManuscripts(fileURLToPath(new URL('../manuscripts', import.meta.url)), { complete: true });
  for (const path of ['/Orbit-Daily.html', '/updated.html', '/orbit/paths']) {
    await page.goto(new URL(path, url).href);
    await page.locator('main[data-page="today"] .daily-topline').waitFor();
  }
  await page.goto(url);
  await ready(page);
  await markEvidence(page, server, 0);
  await setPlan(page, {start:-2,count:5});
  await clickRun(page);
  await page.getByRole('link', { name: '실전 10건' }).click();
  await page.locator('.px-collection li').last().waitFor();
  assert.equal(await page.locator('.px-collection li').count(), 10);
  await screenshot(page, '실전-목록');
  await page.getByRole('link', { name: '최근 실전 이어가기' }).click();
  await result(page);
  await page.getByRole('link', { name: '사건 216건' }).click();
  await page.locator('#daily-list a').last().waitFor();
  assert.equal(await page.locator('#daily-list a').count(), 216);
  for (const listed of practiceCases) {
    const old = catalog.find(row => row.id === listed.id);
    await page.goto(url + '#/daily/' + listed.id);
    await page.getByRole('heading', { name: old.title, exact: true }).waitFor();
    assert.ok(catalog.some(row => row.id === pairId(listed.id)));
  }
  await page.goto(url + '#/today');
  await page.locator('.daily-topline').waitFor();
  assert.ok(await page.evaluate(() => Object.keys(localStorage).some(key => key.startsWith('orbit.daily.v1.day.'))));
  await page.goto(url + '#/map');
  await page.getByRole('link', { name: '실전 판단과 재도전 기록 열기' }).click();
  await ready(page);
  const old = { format: 'orbit-paths/1', records: [{ id: 'aaaa1111-0000-0000-0000-000000000001', at: 1760000000000,
    kind: 'daily-attempt', data: { caseId: '18-10', day: '2025-10-09', choice: 0, opened: [0], clue: 0 } }] };
  const setFile = (p, data, name = 'Orbit.json') => p.locator('#px-import').setInputFiles({
    name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)),
  });
  await setFile(page, old);
  await page.getByText('실전 0회, 기존 기록 1건을 가져왔어요.').waitFor();
  const save = page.waitForEvent('download');
  await action(page, 'export').click();
  const downloaded = await save;
  const archive = JSON.parse(await readFile(await downloaded.path(), 'utf8'));
  assert.equal(archive.format, 'orbit-practice/1');
  assert.deepEqual(archive.legacy, old);
  assert.ok(archive.sessions[0].stages[0].runs.length);
  const fresh = await seededContext(1);
  const imported = watch(await fresh.newPage());
  await imported.goto(url + '?view=records');
  await ready(imported);
  await setFile(imported, archive);
  await imported.getByText('실전 1회, 기존 기록 1건을 가져왔어요.').waitFor();
  await setFile(imported, archive);
  await imported.getByText('실전 0회, 기존 기록 0건을 가져왔어요.').waitFor();
  await action(imported, 'resume').click();
  await result(imported);
  assert.equal((await current(imported, '18-10')).stages[0].condition, 0);
  await imported.getByRole('link', { name: '이 회차 이어서 풀기', exact: true }).click();
  await action(imported, 'restart').click();
  assert.equal(await imported.locator('#px-result-title').count(), 0);
  await imported.getByRole('link', { name: '기록', exact: true }).click();
  await action(imported, 'resume').click();
  await result(imported);
  await imported.getByRole('link', { name: '기본 사건' }).click();
  await imported.getByRole('heading', { name: catalog.find(row => row.id === '18-10').title, exact: true }).waitFor();
  await imported.locator('#daily-result').waitFor();
  await imported.goBack();
  await result(imported);
  await fresh.close();
  await context.close();
  evidence.push('실전 10건, 기존 216건 및 10건 기본 경로·짝 ID, 오늘 추천 핀, 지도, 예전 JSON, 새 JSON 왕복·중복, 재시작과 되돌아가기');

  if (process.env.ORBIT_PRACTICE_HTML) {
    const offline = await seededContext(1, { offline: true, viewport: { width: 390, height: 844 } });
    const page = watch(await offline.newPage());
    const remote = [];
    page.on('request', request => { if (/^https?:/.test(request.url())) remote.push(request.url()); });
    await page.goto(pathToFileURL(process.env.ORBIT_PRACTICE_HTML).href);
    await ready(page);
    const surface = await page.evaluate(() => ({ innerWidth, innerHeight, protocol: location.protocol }));
    assert.deepEqual(surface, { innerWidth: 390, innerHeight: 844, protocol: 'file:' });
    await action(page, 'ai').click();
    assert.equal(await action(page, 'device').count(), 0);
    await page.getByText('파일로 열었어요. 새 기기 내 응답은 로컬 서버에서 받을 수 있어요.', { exact: true }).waitFor();
    assert.equal(await page.getByText('258,000건', { exact: false }).count(), 0);
    const before = await current(page, '18-10');
    assert.equal(before.stages[0].condition, 1);
    await action(page, 'mac-open').click();
    assert.match(await page.locator('.px-mac blockquote').innerText(), /700건\/분/);
    assert.equal(await page.locator('#px-mac-result').count(), 0);
    await action(page, 'mac-run').click();
    assert.match(await page.locator('#px-mac-result').innerText(), /12:03[\s\S]*258,000건/);
    assert.match(await page.locator('#px-mac-result').innerText(), /3분 × 60초\/분 × 500건\/초 \+ 7분 × 60초\/분 × 400건\/초/);
    const after = await current(page, '18-10');
    assert.deepEqual(after.stages[0].plan, before.stages[0].plan);
    assert.equal(after.stages[0].condition, before.stages[0].condition);
    assert.equal(after.stages[0].first, null);
    assert.ok(after.stages[0].ai.find(view => view.kind === 'saved-mac').replayedAt);
    await page.locator('.px-ai').evaluate(node => node.scrollIntoView({ block: 'end' }));
    const captured = await screenshot(page, '저장-Mac-답변-모바일-오프라인');
    await action(page, 'apply-ai').click();
    await clickRun(page);
    assert.deepEqual(remote, []);
    await page.reload();
    await result(page);
    await page.locator('#px-mac-result').waitFor();
    assert.equal((await current(page, '18-10')).stages[0].condition, 1);
    offlineProof = { ...surface, captured, httpRequests: remote.length, before: { boot: 5, plan: before.stages[0].plan },
      after: { boot: 5, plan: after.stages[0].plan }, replayRestored: true, deviceServerRequired: true };
    await offline.close();
    evidence.push('390px file:// 오프라인 · Gemini와 저장 Mac 답변 실행 · 현재 5분 조건과 내 조치 보존 · 복원 · HTTP 요청 0건');
  }

  if (process.env.ORBIT_PRACTICE_DEVICE === '1') {
    const device = await seededContext(0);
    const page = watch(await device.newPage());
    await page.goto(url);
    await ready(page);
    const state = await page.request.get(new URL('/api/review/status', url).href).then(res => res.json());
    assert.equal(state.available, true);
    await markEvidence(page, server, 0);
    await action(page, 'ai').click();
    const sent = page.waitForRequest(request => request.url().endsWith('/api/practice/review'));
    await action(page, 'device').click();
    const body = (await sent).postDataJSON();
    assert.deepEqual(Object.keys(body).sort(), ['caseId', 'opened', 'plan']);
    assert.deepEqual(body.opened, [{ id: 'boot', value: '11:42 · 2분' }]);
    await page.getByText('기기 내 모델의 검토', { exact: true }).waitFor({ timeout: 42000 });
    const reply = await page.locator('.px-ai-reply p').first().textContent();
    assert.ok(reply.length > 5);
    const before = await current(page, '18-10');
    const real = before.stages[0].ai.at(-1);
    assert.ok(validPlan(server, real.proposal));
    await action(page, 'run-device').click();
    const checked = (await current(page, '18-10')).stages[0].ai.at(-1).checked;
    assert.deepEqual(checked.mine, server.simulate(server.input[0], before.stages[0].plan).metrics);
    assert.deepEqual(checked.model, server.simulate(server.input[0], real.proposal).metrics);
    assert.deepEqual((await current(page, '18-10')).stages[0].plan, before.stages[0].plan);
    if (output) await writeFile(join(output, '기기-내-AI-실제-조치.json'), JSON.stringify({ context: body, response: real, calculated: checked }, null, 2) + '\n');
    await screenshot(page, '기기-내-AI-계산');
    await clickRun(page);
    await screenshot(page, '기기-내-AI');
    const live = page.waitForRequest(request => request.url().endsWith('/api/practice/review'));
    await action(page, 'device').click();
    await live;
    await source(page, 1).click();
    assert.equal((await current(page, '18-10')).stages[0].ai.at(-1).status, 'cancelled');
    await action(page, 'retry').click();
    assert.deepEqual((await current(page, '18-10')).stages[1].ai, []);
    assert.equal((await current(page, '18-10')).stages[0].ai.at(-1).status, 'cancelled');
    await device.close();
    evidence.push('Mac 기기 내 모델 실제 응답 · 열린 기동 자료 1건만 전송 · 재도전 때 요청 취소');
  }

  assert.deepEqual(errors, []);
  if (output) await writeFile(join(output, 'Chrome-검증.json'), JSON.stringify({ chrome: browser.version(), viewports, offlineProof, evidence, errors }, null, 2) + '\n');
  for (const entry of evidence) console.log(entry);
} finally {
  await browser.close();
}
