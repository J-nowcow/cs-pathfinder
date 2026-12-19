import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const root = process.env.ORBIT_PRACTICE_URL ?? 'http://127.0.0.1:58746/Orbit-Practice.html';
const url = root + '?view=encore';
const out = process.env.ORBIT_EVIDENCE ?? await mkdtemp(join(tmpdir(), 'orbit-encore-evidence-'));
await mkdir(out, { recursive: true });
const profile = await mkdtemp(join(tmpdir(), 'orbit-encore-chrome-profile-'));
const browser = await chromium.launchPersistentContext(profile, {
  channel: 'chrome', headless: true, hasTouch: true, timezoneId: 'Asia/Seoul', viewport: { width: 390, height: 844 },
});
const page = browser.pages()[0];
browser.setDefaultTimeout(9000);
const errors = [];
const consoleErrors = [];
const watch = p => {
  p.on('pageerror', error => errors.push(error.message));
  p.on('console', message => {
    if (message.type() === 'error' && !message.text().includes('favicon.ico')) consoleErrors.push(message.text());
  });
  return p;
};
watch(page);
browser.on('page', watch);
const action = (p, name) => p.locator('[data-enc="' + name + '"]');
const byName = (p, label) => p.getByRole('button', { name: label, exact: true });
const intro = p => p.getByRole('heading', { name: '정오 공연 예매와 문자 발송', exact: true }).waitFor();
const hidden = async p => {
  assert.equal(await p.locator('.en-results, #en-ai-result, .en-verdict').count(), 0);
  assert.equal(await p.getByText('390,001', { exact: true }).count(), 0);
};
const all = p => p.evaluate(() => JSON.parse(localStorage.getItem('orbit.encore.v1')));
const active = async p => { const data = await all(p); return data.records.find(row => row.id === data.active); };
const snap = async (p, name) => {
  await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await p.screenshot({ path: join(out, name + '.png'), animations: 'disabled' });
};
const mark = async (p, source, label) => {
  await p.locator('[data-enc="source"][data-id="' + source + '"]').click();
  await byName(p, label ?? '근거 표시').click();
};
async function setPlan(p, { start, servers, senders, upgrade }) {
  const plan = { start, servers, senders, upgrade };
  for (const [key, value] of Object.entries(plan)) await p.locator('#en-' + key).selectOption(String(value));
}
async function run(p) {
  await byName(p, '이 계획 실행').click();
  await p.locator('#en-results-title').waitFor();
}
const chartTime = p => p.locator('#en-now').innerText();
async function shotNewTab(width, height, attempt, name, selector, openRules = false) {
  const glass = await browser.newPage();
  try {
    await glass.setViewportSize({ width, height });
    await glass.goto(url + (attempt ? '&attempt=' + attempt : ''));
    await intro(glass);
    if (openRules) await glass.locator('#en-rules summary').click();
    if (selector) await glass.locator(selector).evaluate(node => node.scrollIntoView({ block: 'start' }));
    assert.equal(await glass.evaluate(() => document.documentElement.scrollWidth), width);
    await snap(glass, name);
  } finally { await glass.close(); }
}
const archiveInput = (p, data) => p.locator('#import').setInputFiles({
  name: 'Orbit.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)),
});
const proof = {};
try {
  await page.clock.setFixedTime(new Date('2026-12-20T23:59:00+09:00'));
  await page.goto(url);
  await intro(page);
  assert.equal(await page.title(), '정오 공연 예매와 문자 발송 · Orbit');
  await hidden(page);
  assert.equal(await page.locator('.en-ai').count(), 0);
  await page.locator('#en-rules summary').click();
  assert.match(await page.locator('#en-rules').innerText(), /기본 계약을 먼저[\s\S]*각각 1점[\s\S]*다음 초로 넘기지 않아요/);
  await snap(page, '2차-390-AI없이-목표와-계산-조건');
  await page.locator('#en-rules summary').click();
  await snap(page, '2차-390-첫-화면');
  await shotNewTab(850, 902, null, '2차-850-첫-화면');
  await shotNewTab(850, 902, null, '2차-850-AI없이-목표와-계산-조건', undefined, true);
  await shotNewTab(320, 780, null, '2차-320-첫-화면');
  assert.ok(await byName(page, '이 계획 실행').evaluate(node => node.getBoundingClientRect().bottom <= innerHeight));

  await mark(page, 'flow');
  await mark(page, 'boot');
  await page.locator('#en-predict summary').click();
  await page.locator('#en-prediction').fill('앞 5분에 문자가 쌓여도 12:10에는 0건 예상');
  const starter = { start: -2, servers: 6, senders: 9, upgrade: false };
  await setPlan(page, starter);
  const slider = page.locator('#en-cursor');
  await slider.focus();
  await page.keyboard.press('Home');
  assert.equal(await chartTime(page), '11:55:00');
  await page.keyboard.press('End');
  assert.equal(await chartTime(page), '12:10:00');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await chartTime(page), '12:09:59');
  const chart = page.locator('[data-series="flow"]');
  await chart.tap({ position: { x: 120, y: 12 } });
  assert.notEqual(await chartTime(page), '12:09:59');
  await page.locator('#en-cursor').focus();
  const draft = await active(page);
  await page.clock.setFixedTime(new Date('2026-12-21T00:03:00+09:00'));
  await page.reload();
  await intro(page);
  assert.deepEqual((await active(page)).plan, starter);
  assert.equal((await active(page)).id, draft.id);
  assert.equal((await active(page)).started, draft.started);
  assert.deepEqual((await active(page)).marked, ['flow', 'boot']);
  assert.equal(await page.locator('#en-prediction').inputValue(), draft.prediction);
  assert.equal(await slider.inputValue(), String(draft.time));
  await hidden(page);
  await run(page);
  assert.match(await page.locator('.en-verdict').innerText(), /문자를 모두 보냈어요/);
  assert.match(await page.locator('.en-run-summary').innerText(), /120,000건/);
  assert.match(await page.locator('.en-usage-breakdown').innerText(), /서버 72대·분 \+ 발송 90명·분 → 모형 162점/);
  await byName(page, '12:05').tap();
  assert.equal(await page.locator('#en-value-sms').innerText(), '120,000건');
  await byName(page, '문자 대기 0').tap();
  assert.equal(await chartTime(page), '12:09:00');
  assert.equal(await page.locator('#en-value-sms').innerText(), '0건');
  const early = await active(page);
  assert.equal(early.first.prediction, draft.prediction);
  assert.deepEqual(early.first.marked, ['flow', 'boot']);

  await action(page, 'next').click();
  await hidden(page);
  await action(page, 'ai').click();
  await page.locator('#en-ai-raw summary').click();
  const recorded = JSON.parse(await readFile(new URL('../src/encore-gemini.json', import.meta.url), 'utf8'));
  assert.equal(await page.locator('#en-ai-raw-response').textContent(), recorded.response);
  await hidden(page);
  await mark(page, 'flow');
  await mark(page, 'sender');
  await setPlan(page, starter);
  await run(page);
  const late = await active(page);
  assert.ok(late.beforeAI.at <= late.first.at);
  assert.deepEqual(late.afterAI, late.first);
  assert.match(await page.locator('.en-verdict').innerText(), /30,000건을 보내지 못했어요/);
  await byName(page, '문자 대기 0').tap();
  assert.equal(await chartTime(page), '12:03:00');
  await byName(page, '문자가 다시 쌓인 뒤').tap();
  assert.equal(await chartTime(page), '12:05:01');
  const firstUnsent = byName(page, '첫 미발송 문자 · 390,001번');
  await firstUnsent.click();
  assert.equal(await chartTime(page), '12:09:30');
  assert.match(await page.locator('#en-trace-values').innerText(), /접수 12:09:30 · 예매 처리 12:09:30 · 발송 마감 전 기록 없음/);
  await byName(page, '앞 번호').click();
  assert.equal(await page.locator('#en-trace-id').inputValue(), '390000');
  assert.match(await page.locator('#en-trace-values').innerText(), /발송 12:09:59/);
  await byName(page, '뒤 번호').click();
  await byName(page, '뒤 번호').click();
  assert.equal(await page.locator('#en-trace-id').inputValue(), '390002');
  assert.match(await page.locator('#en-trace-values').innerText(), /마감까지 미발송/);
  await firstUnsent.click();
  await byName(page, '원래 제안 재생').click();
  assert.match(await page.locator('#en-ai-result').innerText(), /Gemini 제안 예매 대기 0건 · 문자 대기 30,000건/);
  await byName(page, '후반에 몰릴 때의 수정안 재생').click();
  assert.match(await page.locator('#en-ai-result').innerText(), /조건부 수정안 예매 대기 0건 · 문자 대기 0건/);
  assert.match(await page.locator('#en-trace-values').innerText(), /Gemini 조건부 수정안[\s\S]*발송 12:09:30/);
  assert.deepEqual((await active(page)).plan, starter);
  const compare = page.locator('.en-comparison tbody tr');
  assert.match(await compare.nth(1).innerText(), /지난 조건에서 실제 실행[\s\S]*초반 집중[\s\S]*0건/);
  assert.match(await compare.nth(2).innerText(), /지난 계획을 현재 조건에서 재실행[\s\S]*후반 집중[\s\S]*30,000건/);
  assert.match(await page.locator('#en-trace-values').innerText(), /지난 조건에서 실제 실행 · 초반 집중[\s\S]*지난 계획을 현재 조건에서 재실행 · 후반 집중/);
  assert.match(await page.locator('#en-overlay-note').innerText(), /점선 · Gemini 조건부 수정안/);
  await byName(page, '지난 실행 선 겹쳐 보기').click();
  assert.match(await page.locator('#en-overlay-note').innerText(), /점선 · 지난 실행 · 초반 집중/);
  await byName(page, '지난 실행 선 겹쳐 보기').click();
  await shotNewTab(850, 902, late.id, '2차-850-후반-3만건-시간축', '.en-workbench');
  await shotNewTab(850, 902, late.id, '2차-850-지난-실행과-재실행-비교', '.en-comparison');
  await shotNewTab(390, 844, late.id, '2차-390-390001번-미발송과-수정안', '.en-trace');
  await shotNewTab(850, 902, late.id, '2차-850-Gemini-조건부-재생', '.en-ai');

  await setPlan(page, { start: 4, servers: 6, senders: 10, upgrade: true });
  await run(page);
  assert.match(await page.locator('.en-verdict').innerText(), /36,000건은 문자 대기에 들어가지 않았어요/);
  assert.equal(await page.locator('#en-value-sms').innerText(), '0건');
  assert.equal(await page.locator('#en-value-booking').innerText(), '36,000건');
  await shotNewTab(390, 844, late.id, '2차-390-문자-0건-처리전-예매-36000건', '.en-results');
  await setPlan(page, { start: 3, servers: 6, senders: 10, upgrade: true });
  await run(page);
  assert.match(await page.locator('#en-trace-values').innerText(), /내 실행[\s\S]*발송 12:09:30[\s\S]*지난 조건에서 실제 실행/);
  const corrected = await active(page);
  assert.deepEqual(corrected.first, late.first);
  assert.equal(corrected.trace, 390001);
  assert.equal(corrected.runs.length, 3);
  await action(page, 'next').click();
  await hidden(page);
  assert.equal((await active(page)).scenario, 'late-5');
  await mark(page, 'boot');
  assert.match(await page.locator('#en-source').innerText(), /5분/);
  const beforeNew = await active(page);
  await page.reload();
  await hidden(page);
  assert.equal((await active(page)).id, beforeNew.id);
  await setPlan(page, { start: 0, servers: 6, senders: 10, upgrade: true });
  await run(page);
  assert.match(await page.locator('.en-verdict').innerText(), /문자를 모두 보냈어요/);
  await action(page, 'next').click();
  await hidden(page);
  assert.equal((await active(page)).scenario, 'early-5');
  await setPlan(page, { ...starter, start: -5 });
  await run(page);
  assert.match(await page.locator('.en-verdict').innerText(), /문자를 모두 보냈어요/);
  await action(page, 'repeat').click();
  assert.equal((await active(page)).mode, 'repeat');
  await hidden(page);

  for (const caseId of ['18-10', '05-01']) {
    await page.goto(root + '?case=' + caseId);
    const source = page.locator('[data-px="source"]').first();
    await source.click();
    const original = await page.evaluate(id => {
      const bucket = JSON.parse(localStorage.getItem('orbit.practice.v1.case.' + id));
      return bucket.sessions.find(row => row.id === bucket.active);
    }, caseId);
    await page.locator('.px-footer').getByRole('link', { name: '정오 공연 예매와 문자 발송' }).click();
    await intro(page);
    await page.locator('.en-return').click();
    await source.waitFor();
    assert.equal(new URL(page.url()).searchParams.get('attempt'), original.id);
    assert.equal(await source.getAttribute('aria-pressed'), 'true');
  }
  await page.getByRole('link', { name: '실전', exact: true }).click();
  assert.equal(await page.locator('.px-collection ol li').count(), 10);
  await page.getByRole('link', { name: '사건', exact: true }).click();
  await page.locator('#daily-list li > a:first-child').last().waitFor();
  assert.equal(await page.locator('#daily-list li > a:first-child').count(), 216);
  await page.goto(root + '?view=records');
  const download = page.waitForEvent('download');
  await page.locator('[data-do="export"]').click();
  const exported = JSON.parse(await readFile(await (await download).path(), 'utf8'));
  assert.ok(exported.encore.records.some(row => row.id === corrected.id && row.runs.length === 3));
  assert.ok(exported.encore.records.some(row => row.mode === 'repeat' && row.first === null));
  const legacy = { format: 'orbit-paths/1', records: [{
    id: 'aaaa1111-0000-0000-0000-000000000001', at: 1760000000000,
    kind: 'daily-attempt', data: { caseId: '18-10', day: '2025-10-09', choice: 0, opened: [0], clue: 0 },
  }] };
  await archiveInput(page, legacy);
  await page.getByText('1건을 가져왔어요.').waitFor();
  await archiveInput(page, exported);
  await page.getByText('이미 가진 기록이에요.').waitFor();
  const conflict = structuredClone(exported);
  conflict.encore.records[0].prediction = '충돌 시험';
  await archiveInput(page, conflict);
  await page.getByText(/같은 예매 회차 ID에 다른 기록/).waitFor();

  if (process.env.ORBIT_PRACTICE_HTML) {
    const offline = await browser.newPage();
    const requests = [];
    offline.on('request', req => { if (/^https?:/.test(req.url())) requests.push(req.url()); });
    await browser.setOffline(true);
    await offline.goto(pathToFileURL(process.env.ORBIT_PRACTICE_HTML).href + '?view=encore');
    await intro(offline);
    await hidden(offline);
    await setPlan(offline, starter);
    await run(offline);
    await action(offline, 'ai').click();
    await byName(offline, '원래 제안 재생').click();
    await offline.locator('#en-ai-result').waitFor();
    await offline.reload();
    await offline.locator('#en-ai-result').waitFor();
    assert.deepEqual(requests, []);
    await offline.goto(pathToFileURL(process.env.ORBIT_PRACTICE_HTML).href + '?view=records');
    await archiveInput(offline, exported);
    await offline.getByRole('status').filter({hasText:/가져왔어요/}).waitFor();
    const archived = offline.locator('a[href="?view=encore&attempt=' + corrected.id + '"]');
    await archived.click();
    await offline.locator('#en-results-title').waitFor();
    assert.equal(await offline.locator('#en-trace-id').inputValue(), '390001');
    assert.equal((await all(offline)).records.find(row => row.id === corrected.id).runs.length, 3);
    proof.offlineHttpRequests = requests;
    proof.importedEncoreRecords = exported.encore.records.length;
    await offline.close();
    await browser.setOffline(false);
  }
  const reviewPage = await browser.newPage();
  await reviewPage.setViewportSize({ width: 850, height: 902 });
  await reviewPage.addInitScript(() => {
    const random = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = values => values instanceof Uint32Array && values.length === 1 ? (values[0] = 0, values) : random(values);
  });
  await reviewPage.clock.setFixedTime(new Date('2026-12-19T22:00:00+09:00'));
  await reviewPage.goto(root + '?view=cases');
  await reviewPage.evaluate(() => localStorage.removeItem('orbit.practice.v1.case.18-10'));
  await reviewPage.goto(root + '?case=18-10');
  const source = reviewPage.locator('[data-px="source"][data-i="0"]');
  const connected = reviewPage.locator('.px-kicker a[href*="view=encore"]');
  assert.ok(await connected.evaluate(node => node.getBoundingClientRect().bottom < innerHeight));
  await snap(reviewPage, '2차-850-오늘-추천과-연결-연습');
  await reviewPage.setViewportSize({ width: 390, height: 844 });
  await snap(reviewPage, '2차-390-첫-화면-연결-연습');
  if (await source.getAttribute('aria-pressed') !== 'true') await source.click();
  if (await reviewPage.locator('[data-row="boot"]').getAttribute('aria-pressed') !== 'true') {
    await reviewPage.locator('[data-row="boot"]').click();
  }
  await reviewPage.locator('#plan-start').selectOption('-2');
  await reviewPage.locator('#plan-count').fill('5');
  await byName(reviewPage, '실행하고 비교').click();
  await reviewPage.locator('.px-boundary-tools summary').click();
  assert.equal(await reviewPage.locator('.px-comparison').count(), 1);
  await reviewPage.locator('[data-px="boundary"]').click();
  assert.equal(await reviewPage.locator('.px-comparison').count(), 2);
  await byName(reviewPage, '살펴본 다른 조건으로 재도전').click();
  await source.click();
  await reviewPage.locator('[data-row="boot"]').click();
  await reviewPage.locator('#plan-start').selectOption('-5');
  await reviewPage.locator('#plan-count').fill('5');
  await byName(reviewPage, '실행하고 비교').click();
  await reviewPage.clock.setFixedTime(new Date('2026-12-20T09:00:00+09:00'));
  await reviewPage.getByRole('link', { name: '내 지도', exact: true }).click();
  await reviewPage.locator('.orbit-progress a[href*="case=18-10"][href*="review=1"]').click();
  assert.equal(await reviewPage.locator('#px-recap-title').innerText(), '12월 19일 조사 기록');
  assert.equal(await reviewPage.evaluate(() => document.activeElement?.id), 'px-recap-title');
  assert.ok(await reviewPage.locator('#px-recap-title').evaluate(node => node.getBoundingClientRect().top >= 0
    && node.getBoundingClientRect().bottom <= innerHeight));
  await snap(reviewPage, '2차-390-어제-복기-초점');
  await reviewPage.getByRole('link', { name: '첫 현장 첫 판단', exact: true }).click();
  await reviewPage.waitForURL(value => value.searchParams.get('review') === '0');
  await reviewPage.waitForFunction(() => document.activeElement?.id === 'px-recap-title');
  assert.match(await reviewPage.locator('.px-recap').innerText(), /11:58/);
  await reviewPage.setViewportSize({ width: 850, height: 902 });
  await reviewPage.reload();
  await snap(reviewPage, '2차-850-조건별-첫-판단');
  await reviewPage.close();
  assert.deepEqual(errors, []);
  assert.deepEqual(consoleErrors, []);
  proof.profile = profile;
  proof.front = early;
  proof.lateBeforeCorrection = late;
  proof.lateAfterCorrection = corrected;
  proof.pageErrors = errors;
  proof.consoleErrors = consoleErrors;
  proof.screens = ['320×780', '390×844', '850×902'];
  await writeFile(join(out, '2차-Chrome-기록.json'), JSON.stringify(proof, null, 2) + '\n');
  console.log('Chrome · 두 실전 왕복 · 390/850 · 터치와 키보드 · 자정 재개 · 390001번과 앞뒤 · Gemini 원문과 두 조치 · JSON · 파일 오프라인');
} finally { await browser.close(); }
