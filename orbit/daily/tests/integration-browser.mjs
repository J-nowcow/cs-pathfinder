import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { practiceById } from '../src/practice-model.js';
import { firstQuery } from '../modules/order-sql/src/model.js';

const root = process.env.ORBIT_PRACTICE_URL ?? 'http://127.0.0.1:58746/Orbit-Practice.html';
const offline = pathToFileURL(process.env.ORBIT_PRACTICE_HTML ?? new URL('../dist/Orbit-Practice.html', import.meta.url).pathname).href;
const evidence = process.env.ORBIT_EVIDENCE ?? await mkdtemp(join(tmpdir(), 'orbit-round3-evidence-'));
await mkdir(evidence, { recursive: true });
const principles = JSON.parse(await readFile(new URL('../src/practice-principles.json', import.meta.url)));
const questions = Object.fromEntries(JSON.parse(await readFile(new URL('../examples/pathfinder-index.json', import.meta.url))).map(q => [q.id, q]));
const sqlCapture = JSON.parse(await readFile(new URL('../modules/order-sql/src/주문-Gemini.json', import.meta.url)));
const sqlLedgers = JSON.parse(await readFile(new URL('../modules/order-sql/src/conditions.json', import.meta.url))).conditions;
const profile = await mkdtemp(join(tmpdir(), 'orbit-round3-chrome-profile-'));
const context = await chromium.launchPersistentContext(profile, {
  channel: 'chrome', headless: true, timezoneId: 'Asia/Seoul', hasTouch: true,
});
await context.addInitScript(() => {
  const getRandomValues = crypto.getRandomValues.bind(crypto);
  crypto.getRandomValues = values => values instanceof Uint32Array && values.length === 1
    ? (values[0] = 0, values) : getRandomValues(values);
});
const errors = [];
function watch(page) {
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', line => {
    if (line.type() === 'error' && !line.text().includes('favicon.ico')) errors.push(line.text());
  });
  return page;
}
context.on('page', watch);
const page = watch(context.pages()[0]);
const proof = { chrome: await page.evaluate(() => navigator.userAgent), principles: [], sqlite: [], viewports: [] };
const visible = (p, selector) => p.locator(selector).waitFor();
const button = (p, label) => p.getByRole('button', { name: label, exact: true });
const h = (p, selector) => p.locator(selector).textContent();
const key = (p, selector, keypress = 'Enter') => p.locator(selector).press(keypress);
const fit = (p, width, selector = 'main') => p.locator(selector).evaluate((node, w) => {
  return document.documentElement.scrollWidth === w && node.scrollWidth <= node.clientWidth + 1;
}, width);
const screenshot = async (p, name) => {
  await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await p.screenshot({ path: join(evidence, name + '.png'), animations: 'disabled' });
};
function state(p, id) {
  return p.evaluate(caseId => {
    const ledger = JSON.parse(localStorage.getItem('orbit.practice.v1.case.' + caseId));
    return ledger.sessions.find(session => session.id === ledger.active);
  }, id);
}
const practiceRun = p => button(p, '실행하고 비교').click();
async function sqlStatus(p) {
  await p.waitForFunction(() => document.querySelector('.orbit-sql [data-stop]').disabled);
  return h(p, '.osl-status');
}
async function localRun(p) {
  await p.locator('[data-run]').click();
  return sqlStatus(p);
}

try {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const item of principles) {
    const origin = root + '?case=' + item.id;
    assert.ok(practiceById[item.next]);
    assert.equal(questions[item.pathfinder.id].title, item.pathfinder.title);
    await page.goto(origin);
    await visible(page, '#px-title');
    assert.equal(await page.locator('#px-why, #px-why-answer').count(), 0);
    await practiceRun(page);
    await key(page, '#px-why-summary');
    assert.equal(await h(page, '#px-why h3'), item.title);
    assert.equal(await h(page, '.px-why-example h4'), '별도 예시');
    assert.match(await h(page, '#px-why'), new RegExp(item.question.replace(/[.*+?^$`{}()|[\]\\]/g, '\\$&')));
    assert.equal(await page.locator('#px-why-answer, #px-why a[target="_blank"]').count(), 0);
    const observation = await h(page, '.px-why-reading p');
    assert.equal(await h(page, '.px-why-reading h4'), '내가 실행한 결과');
    assert.ok(observation.length > 4);
    const savedRun = (await state(page, item.id)).stages[0].runs.at(-1);
    if (item.id === '06-11') await screenshot(page, '3차-390-원리-예시-답-열기-전');
    await button(page, '예시 답 확인').click();
    assert.equal(await h(page, '#px-why-answer > p:first-child'), item.answer);
    assert.equal(await page.locator('#px-why-answer a').getAttribute('href'), item.url);
    assert.equal(await page.locator('#px-why-answer a').getAttribute('target'), '_blank');
    if (item.id === '06-11') {
      await page.locator('#px-why-summary').evaluate(node => node.scrollIntoView({ block: 'start' }));
      await screenshot(page, '3차-390-원리-예시-답과-문서');
    }
    await key(page, '#px-pathfinder', 'Enter');
    await page.waitForURL(new RegExp('#/indexed/' + item.pathfinder.id + '$'));
    assert.match(await page.title(), new RegExp(item.pathfinder.title.slice(0, 6)));
    await page.getByRole('link', {name:/원래 실전으로 돌아가기/}).click();
    await visible(page, '#px-why .px-why-body');
    assert.equal(await page.locator('#px-pathfinder').evaluate(node => document.activeElement === node), true);
    await page.locator('#px-another-practice').focus();
    const originalScroll = await page.evaluate(() => window.scrollY);
    await key(page, '#px-another-practice');
    await page.waitForURL(value => value.searchParams.get('case') === item.next);
    await page.locator('.px-return-check').click();
    await visible(page, '#px-why .px-why-body');
    assert.equal(await page.locator('#px-another-practice').evaluate(node => document.activeElement === node), true);
    assert.ok(Math.abs((await page.evaluate(() => window.scrollY)) - originalScroll) < 200);
    const restored = (await state(page, item.id)).stages[0].runs.at(-1);
    assert.deepEqual(restored, savedRun);
    proof.principles.push({ id: item.id, pathfinder: item.pathfinder.id, next: item.next, observation, position: originalScroll });
  }
  await page.goto(root + '?view=cases');
  assert.equal(await page.locator('.px-collection ol li').count(), 10);
  assert.equal(await page.locator('.px-other-labs a').count(), 3);

  for (let i = 0; i < 4; i++) assert.deepEqual(sqlLedgers[i].raw, practiceById['02-06'].raw(practiceById['02-06'].input[i]));
  await page.goto(root + '?case=02-06');
  await page.selectOption('#plan-mode', 'orders');
  await practiceRun(page);
  await page.selectOption('#probe-probe', '2');
  const originalStage = (await state(page, '02-06')).stages.at(-1);
  await page.locator('#px-order-sql').focus();
  const hostScroll = await page.evaluate(() => scrollY);
  await key(page, '#px-order-sql');
  await visible(page, '.orbit-sql[open]');
  assert.equal(await page.locator('.osl-condition').inputValue(), String(originalStage.condition));
  assert.equal(await page.locator('[data-page="2"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('[data-ai], .osl-output > *').count(), 0);
  const expected = [
    [20, 20, 20], [20, 20, 8], [20, 20, 20], [20, 20, 20], [20, 20, 7],
  ];
  for (const [condition, counts] of expected.entries()) {
    await page.selectOption('.osl-condition', String(condition));
    const status = await localRun(page);
    const actual = [];
    for (const [i, count] of counts.entries()) {
      await page.locator('[data-page="' + i + '"]').click();
      const line = await h(page, '.osl-output h3');
      assert.match(line, new RegExp(count + '행'));
      actual.push(line);
    }
    proof.sqlite.push({ condition, status, actual });
  }
  await page.selectOption('.osl-condition', '0');
  await localRun(page);
  await page.locator('.osl-ai > summary').click();
  assert.equal(await h(page, '[data-original-response]'), '');
  await page.selectOption('.osl-condition', '4');
  await page.locator('[data-ai="A"]').click();
  assert.match(await sqlStatus(page), /세 쪽이 계약을 충족/);
  assert.equal(await h(page, '[data-original-input]'), sqlCapture.input);
  assert.equal(await h(page, '[data-original-response]'), sqlCapture.response);
  await page.locator('[data-ai="B"]').click();
  assert.match(await sqlStatus(page), /차이/);
  await page.locator('[data-mine]').click();
  assert.equal(await h(page, '[data-original-response]'), '');
  const queryMarker = 'SELECT order_id, item_no FROM zz_orbit_local_draft';
  await page.locator('.osl-editor').fill(queryMarker);
  assert.match(await localRun(page), /no such table/);
  await page.reload();
  await visible(page, '.orbit-sql[open]');
  assert.equal(await page.locator('.osl-editor').inputValue(), queryMarker);
  assert.equal(await page.locator('.osl-condition').inputValue(), '4');
  assert.equal(await page.locator('.osl-output > *').count(), 0);
  const slow = 'WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x + 1 FROM n WHERE x < 1000000000) SELECT max(x) AS order_id, 1 AS item_no FROM n';
  await page.locator('.osl-editor').fill(slow);
  await page.locator('[data-run]').click();
  await page.locator('[data-stop]').click();
  assert.match(await sqlStatus(page), /중단했어요/);
  await page.locator('.osl-editor').fill(firstQuery);
  await localRun(page);
  await page.locator('.osl-editor').fill(queryMarker);
  await page.keyboard.press('Escape');
  await page.locator('.orbit-sql').waitFor({ state: 'detached' });
  assert.equal(await page.locator('#px-order-sql').evaluate(node => document.activeElement === node), true);
  assert.equal(await page.locator('#plan-mode').inputValue(), 'orders');
  assert.equal(await page.locator('#probe-probe').inputValue(), '2');
  assert.ok(Math.abs(await page.evaluate(() => scrollY) - hostScroll) < 4);
  assert.deepEqual((await state(page, '02-06')).stages.at(-1), originalStage);
  await page.goto(root + '?view=records');
  const [download] = await Promise.all([page.waitForEvent('download'), button(page, '기록 내보내기').click()]);
  const archive = await readFile(await download.path(), 'utf8');
  assert.doesNotMatch(archive, /zz_orbit_local_draft|orbit-sql-draft/);

  for (const [width, height] of [[320, 780], [390, 844], [850, 902], [1440, 900]]) {
    const screen = await context.newPage({ viewport: { width, height } });
    await screen.setViewportSize({ width, height });
    await screen.goto(root + '?view=encore');
    assert.equal(await screen.locator('.en-track').count(), 1);
    assert.equal(await screen.locator('.en-results').count(), 0);
    assert.equal(await h(screen, '#en-value-flow'), '1,000건/초');
    assert.ok(await fit(screen, width));
    await screenshot(screen, '3차-' + width + '-예매-실행-전');
    if (await screen.locator('.en-chart-source').getAttribute('aria-expanded') === 'true') await key(screen, '.en-chart-source');
    await key(screen, '.en-chart-source');
    assert.match(await h(screen, '#en-source'), /1,000건/);
    assert.deepEqual(await screen.locator('#en-source .en-rate').allTextContents(), ['1,000건/초', '400건/초']);
    assert.equal(await screen.locator('.en-results').count(), 0);
    if (width === 390) await screenshot(screen, '3차-390-차트에서-유입-자료');
    await screen.evaluate(() => localStorage.removeItem('orbit.sql.draft.v1'));
    await screen.goto(root + '?case=02-06&lab=sql');
    await visible(screen, '.orbit-sql[open]');
    assert.ok(await fit(screen, width, '.orbit-sql'));
    const preview = screen.locator('.osl-preview');
    assert.equal(await preview.evaluate(node => node.open), width > 700);
    assert.equal(await preview.locator('tbody tr').count(), 5);
    const chosen = Number(await screen.locator('.osl-condition').inputValue());
    assert.deepEqual(await preview.locator('tbody td').allTextContents(), sqlLedgers[chosen].raw.slice(0, 5)
      .flatMap(row => [String(row.orderId), String(row.itemRows)]));
    if (width === 850) await screenshot(screen, '3차-850-SQL-실행-전');
    await screen.locator('.osl-editor').fill(firstQuery);
    await localRun(screen);
    assert.equal(await preview.isVisible(), false);
    await screen.locator('[data-page="0"]').click();
    if (width < 700) await screen.locator('.osl-output h3').evaluate(node => node.scrollIntoView({ block: 'start' }));
    await screenshot(screen, '3차-' + width + '-SQLite-실행-결과');
    proof.viewports.push({ width, height, sqlite: await h(screen, '.osl-output h3') });
    await screen.close();
  }

  const file = await context.newPage();
  const fileRequests = [];
  file.on('request', m => { if (m.url().startsWith('http')) fileRequests.push(m.url()); });
  await file.setViewportSize({ width: 390, height: 844 });
  await context.setOffline(true);
  await file.goto(offline + '?case=02-06&lab=sql');
  await visible(file, '.orbit-sql[open]');
  assert.match(await localRun(file), /차이/);
  await file.locator('.osl-ai > summary').click();
  await file.locator('[data-ai="A"]').click();
  assert.match(await sqlStatus(file), /계약을 충족/);
  assert.equal(await h(file, '[data-original-response]'), sqlCapture.response);
  await file.goto(offline + '?case=06-11');
  await practiceRun(file);
  await key(file, '#px-why-summary');
  await button(file, '예시 답 확인').click();
  assert.match(await h(file, '#px-why-answer'), /공식 문서는 인터넷에 연결하면 열 수 있어요/);
  await screenshot(file, '3차-390-파일-오프라인-원리');
  await file.goto(offline + '?view=encore');
  assert.equal(await file.locator('.en-track').count(), 1);
  await button(file, '이 계획 실행').click();
  assert.equal(await file.locator('.en-track').count(), 3);
  assert.deepEqual(fileRequests, []);
  proof.offline = { httpRequests: fileRequests.length, sql: 'SQLite와 제안 A 결과', why: '답과 인터넷 연결 안내', encore: '차트 실행' };
  assert.deepEqual(errors, []);
  await writeFile(join(evidence, '3차-Chrome-기록.json'), JSON.stringify(proof, null, 2) + '\n');
  console.log('실전 10개 원리와 Pathfinder·연결 왕복, SQLite 원장 5개, Gemini A/B, 중단·오류·복원·기록 분리, 4개 화면, 파일 오프라인');
} finally {
  await context.close();
}
