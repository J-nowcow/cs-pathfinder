import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const url = process.env.ORBIT_PRACTICE_URL ?? 'http://127.0.0.1:58746/Orbit-Practice.html';
const output = process.env.ORBIT_EVIDENCE ?? await mkdtemp(join(tmpdir(), 'orbit-round1-screens-'));
const profile = await mkdtemp(join(tmpdir(), 'orbit-round1-chrome-profile-'));
await mkdir(output, { recursive: true });
const browser = await chromium.launchPersistentContext(profile, {
  channel: 'chrome', headless: true, hasTouch: true, timezoneId: 'Asia/Seoul', viewport: { width: 390, height: 844 },
});
await browser.addInitScript(() => {
  const random = crypto.getRandomValues.bind(crypto);
  crypto.getRandomValues = values => values instanceof Uint32Array && values.length === 1 ? (values[0] = 0, values) : random(values);
});
const page = browser.pages()[0];
page.setDefaultTimeout(9000);
const errors = [];
browser.on('page', tab => tab.on('pageerror', error => errors.push(error.message)));
page.on('pageerror', error => errors.push(error.message));
const action = (p, name) => p.locator('[data-px="' + name + '"]');
const practice = p => p.locator('main[data-page="practice"] h1').waitFor();
const run = p => p.getByRole('button', { name: '실행하고 비교' }).click();
const active = (p, id, requested) => p.evaluate(({ id, requested }) => {
  const bucket = JSON.parse(localStorage.getItem('orbit.practice.v1.case.' + id));
  return requested ? bucket.sessions.find(row => row.id === requested) : bucket.sessions.find(row => row.id === bucket.active);
}, { id, requested });
const saveShot = async (name, p = page) => {
  await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await p.screenshot({ path: join(output, name + '.png'), animations: 'disabled' });
};
const review = () => page.locator('.px-next').first().innerText();
async function mark(id) {
  await action(page, 'source').first().click();
  await page.locator('[data-row="' + id + '"]').click();
}
async function ensureNoAnswer() {
  assert.equal(await page.locator('#px-result, #px-result-title, .px-ai, .px-prior-results, .px-recap').count(), 0);
}
const proof = {};
try {
  await page.clock.setFixedTime(new Date('2026-12-20T23:58:00+09:00'));
  await page.goto(url);
  await practice(page);
  assert.equal(await page.title(), '정오의 행사 트래픽 · Orbit 실전');
  assert.equal(await page.locator('.px-source-row').count(), 0);
  await ensureNoAnswer();
  await saveShot('1차-390-첫-진입');
  await mark('boot');
  await page.locator('#plan-start').selectOption('-2');
  await page.locator('#plan-count').fill('');
  await page.locator('.px-note summary').click();
  await page.locator('#px-note').fill('기동이 끝나는 시각을 본 뒤 정오와 비교');
  const draft = await active(page, '18-10');
  await page.clock.setFixedTime(new Date('2026-12-21T00:02:00+09:00'));
  await page.reload();
  await practice(page);
  const loaded = await active(page, '18-10');
  assert.equal(loaded.id, draft.id);
  assert.equal(loaded.stages[0].started, draft.stages[0].started);
  assert.equal(await page.locator('#plan-count').inputValue(), '');
  assert.equal(await page.locator('#plan-start').inputValue(), '-2');
  assert.equal(await page.locator('#px-note').inputValue(), '기동이 끝나는 시각을 본 뒤 정오와 비교');
  assert.equal(await page.locator('[data-row="boot"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('.px-note').getAttribute('open'), '');
  await ensureNoAnswer();
  await saveShot('1차-390-자정-이후-재개');

  await page.locator('#plan-count').fill('5');
  await action(page, 'hint').click();
  assert.match(await page.locator('#px-hint').innerText(), /준비 시간/);
  assert.equal(await page.locator('.px-comparison').count(), 0);
  await run(page);
  assert.match(await review(), /이 회차에서 힌트를 열었어요/);
  const early = await active(page, '18-10');
  assert.equal(early.stages[0].first.hadHint, true);
  assert.equal(early.stages[0].first.hadAI, false);
  assert.equal(early.stages[0].first.marked, 'boot');
  await action(page, 'view-recap').click();
  await saveShot('1차-390-오늘-근거와-다음');
  await page.getByRole('link', { name: '사건', exact: true }).click();
  await page.locator('#daily-list li > a:first-child').last().waitFor();
  assert.equal(await page.locator('#daily-list li > a:first-child').count(), 216);
  await page.goBack();
  await practice(page);
  assert.equal(new URL(page.url()).searchParams.get('attempt'), early.id);
  assert.equal((await active(page, '18-10')).id, early.id);
  for (const index of [1, 2]) {
    const link = page.locator('.px-footer a').nth(index);
    await link.click();
    assert.match(new URL(page.url()).hash, index === 1 ? /#\/(principle|indexed|questions|library)/ : /#\/daily/);
    await page.getByRole('link', { name: /실전으로/ }).click();
    await practice(page);
    assert.equal(new URL(page.url()).searchParams.get('attempt'), early.id);
  }
  proof.midnight = { id: loaded.id, originalStarted: draft.stages[0].started, restoredStarted: loaded.stages[0].started,
    emptyNumericDraft: loaded.stages[0].numberDraft.count, evidence: early.stages[0].first.marked, hintWithoutAI: early.stages[0].first.hadHint };

  await page.goto(url + '?case=06-11');
  await practice(page);
  await mark('budget');
  await page.locator('#plan-attempts').fill('1');
  await run(page);
  await action(page, 'retry').click();
  await ensureNoAnswer();
  await page.locator('#plan-attempts').fill('2');
  await run(page);
  assert.match(await review(), /표시한 근거가 없어요/);
  const noEvidence = await active(page, '06-11');
  assert.equal(noEvidence.stages[1].first.marked, null);
  assert.deepEqual(noEvidence.stages[1].first.metrics.mine, [300, 0, 2]);
  await mark('budget');
  await run(page);
  assert.match(await review(), /첫 실행 뒤에 근거를 표시했어요/);
  const lateEvidence = await active(page, '06-11');
  assert.equal(lateEvidence.stages[1].first.marked, null);
  assert.equal(lateEvidence.stages[1].completion.run.marked, 'budget');
  await action(page, 'view-recap').click();
  await saveShot('1차-390-300ms-뒤늦게-고른-근거');

  await action(page, 'fresh').click();
  await ensureNoAnswer();
  await mark('budget');
  await page.locator('#plan-attempts').fill('2');
  await run(page);
  const over = await active(page, '06-11');
  assert.deepEqual(over.stages[0].first.metrics.mine, [300, 1, 2]);
  assert.match(await review(), /시한을 1ms 넘겼어요/);
  assert.match(await page.locator('.px-budget-label').last().innerText(), /시한 299ms · 가장 늦으면 300ms · 1ms 초과/);
  assert.deepEqual(await page.locator('.px-budget-legend').last().locator('li').allTextContents(),
    ['조회 100ms', '재시도 대기 80ms', '응답 준비 20ms']);
  const order = page.locator('.px-budget-order summary');
  await order.focus();
  await page.keyboard.press('Enter');
  assert.deepEqual(await page.locator('.px-budget-order li').allTextContents(),
    ['1번째 조회 100ms', '재시도 대기 80ms', '2번째 조회 100ms', '응답 준비 20ms']);
  assert.equal(await page.locator('.px-budget-order').getAttribute('open'), '');
  await order.tap();
  assert.equal(await page.locator('.px-budget-order').getAttribute('open'), null);
  await order.tap();
  await page.locator('.px-budget').evaluate(node => node.scrollIntoView({ block: 'center' }));
  await saveShot('1차-390-299ms-시간-범례와-구간');
  await page.locator('#plan-attempts').fill('1');
  await run(page);
  const corrected = await active(page, '06-11');
  assert.deepEqual(corrected.stages[0].first.metrics.mine, [300, 1, 2]);
  assert.deepEqual(corrected.stages[0].completion.run.metrics.mine, [120, 0, 1]);
  await action(page, 'view-recap').click();
  await saveShot('1차-390-299ms-조치-수정');
  const captureRecap = async (width, height) => {
    const tab = await browser.newPage();
    try {
      await tab.setViewportSize({ width, height });
      await tab.clock.setFixedTime(new Date('2026-12-21T00:02:00+09:00'));
      await tab.goto(url + '?case=06-11&attempt=' + corrected.id);
      await tab.locator('#px-follow-title').waitFor();
      await tab.locator('#px-follow-title').evaluate(node => node.scrollIntoView({ block: 'start' }));
      for (const selector of ['#px-recap-title', '.px-recap .px-next', '.px-follow [data-px="fresh"]']) {
        assert.ok(await tab.locator(selector).evaluate(node => {
          const bounds = node.getBoundingClientRect();
          return bounds.top >= 0 && bounds.bottom <= innerHeight;
        }), selector + ' visible at ' + width);
      }
      const dom = await tab.evaluate(() => ({
        width: innerWidth, height: innerHeight,
        resultCards: document.querySelectorAll('.px-result').length,
        recapCards: document.querySelectorAll('.px-recap').length,
        resultBottom: Math.round(document.querySelector('.px-result').getBoundingClientRect().bottom),
        recapTop: Math.round(document.querySelector('.px-recap').getBoundingClientRect().top),
        bottomRegion: document.elementFromPoint(innerWidth / 2, innerHeight - 12)?.closest('section, footer, article')?.className,
      }));
      assert.equal(dom.resultCards, 1);
      assert.equal(dom.recapCards, 1);
      assert.ok(dom.resultBottom < dom.recapTop);
      assert.notEqual(dom.bottomRegion, 'px-result');
      await saveShot('1차-' + width + '-299ms-첫-판단과-다음-버튼', tab);
      return dom;
    } finally {
      await tab.close();
    }
  };
  proof.recapCaptures = [await captureRecap(390, 844), await captureRecap(850, 902)];

  await action(page, 'fresh').click();
  await ensureNoAnswer();
  await mark('budget');
  await page.locator('#plan-attempts').fill('2');
  await run(page);
  const at301 = await active(page, '06-11');
  assert.equal(at301.stages[0].condition, 3);
  await action(page, 'fresh').click();
  await ensureNoAnswer();
  await mark('budget');
  await page.locator('#plan-attempts').fill('2');
  await run(page);
  const at479 = await active(page, '06-11');
  assert.equal(at479.stages[0].condition, 4);
  assert.match(await review(), /다른 조건에서도 지난 조치가 목표를 맞혔어요/);
  await action(page, 'restart').click();
  await ensureNoAnswer();
  const repeated = await active(page, '06-11');
  assert.equal(repeated.prior.mode, 'repeat');
  assert.equal(repeated.stages[0].condition, at479.stages[0].condition);
  assert.notEqual(repeated.id, at479.id);
  assert.deepEqual((await active(page, '06-11', at479.id)).stages[0].first, at479.stages[0].first);
  await page.reload();
  await ensureNoAnswer();
  assert.equal((await active(page, '06-11')).id, repeated.id);
  await page.goto(url);
  await practice(page);
  assert.equal(await page.locator('h1').innerText(), '요금 조회의 응답 시한');
  assert.equal((await active(page, '06-11')).id, repeated.id);
  await mark('budget');
  await page.locator('#plan-attempts').fill('2');
  await run(page);
  assert.equal((await active(page, '06-11')).prior.mode, 'repeat');
  await action(page, 'fresh').click();
  await ensureNoAnswer();
  await mark('budget');
  await page.locator('#plan-attempts').fill('3');
  await run(page);
  const at480 = await active(page, '06-11');
  assert.equal(at480.stages[0].condition, 5);
  assert.equal(await action(page, 'fresh').count(), 0);
  await page.reload();
  assert.equal(await action(page, 'fresh').count(), 0);
  assert.match(await review(), /연결된 사건/);
  proof.boundary = { at300: lateEvidence.stages[1], at299: corrected.stages[0], at301: at301.stages[0],
    at479: at479.stages[0], at480: at480.stages[0],
    repeated: { id: repeated.id, prior: repeated.prior, visibleCondition: '같은 조건 다시 풀기' } };

  await page.goto(url + '?case=18-10');
  await practice(page);
  await action(page, 'ai').click();
  await page.route('**/api/review/status', route => route.fulfill({ json: { available: true, token: 'local-test-token' } }));
  let reply;
  let received;
  const deviceRequest = new Promise(resolve => { received = resolve; });
  await page.route('**/api/practice/review', async route => {
    received(route.request().postDataJSON());
    await new Promise(resolve => { reply = resolve; });
    await route.fulfill({ json: { status: 'ready', reply: '뒤늦은 테스트 답변', proposal: { start: -2, count: 5 } } }).catch(() => {});
  });
  await action(page, 'device').click();
  const request = await deviceRequest;
  await action(page, 'cancel-device').click();
  reply();
  await page.getByText(/검토를 중단했어요/).waitFor();
  const cancelled = await active(page, '18-10');
  assert.equal(cancelled.stages[0].ai.at(-1).status, 'cancelled');
  assert.equal(cancelled.stages[0].ai.at(-1).proposal, undefined);
  assert.equal(await page.getByText('뒤늦은 테스트 답변', { exact: true }).count(), 0);
  await page.reload();
  await page.getByText(/검토를 중단했어요/).waitFor();
  await page.unroute('**/api/review/status');
  await page.unroute('**/api/practice/review');
  await page.route('**/api/review/status', route => route.fulfill({ json: { available: false } }));
  await action(page, 'device').click();
  await page.getByText(/이번 기기 내 요청만 응답을 받지 못했어요/).waitFor();
  const unavailable = await active(page, '18-10');
  assert.equal(unavailable.stages[0].ai.at(-1).status, 'error');
  assert.equal(unavailable.stages[0].ai.at(-1).reply, undefined);
  await action(page, 'apply-ai').click();
  await run(page);
  const afterHelp = await active(page, '18-10');
  assert.equal(afterHelp.stages[0].afterHelp.hadAI, true);
  assert.equal(afterHelp.stages[0].first.hadAI, false);
  await page.locator('.px-method summary').click();
  assert.match(await page.locator('.px-method').innerText(), /앱에서 AI 제안을 열기 전 첫 실행/);
  proof.device = { request, statusAfterCancel: cancelled.stages[0].ai.at(-1).status,
    unavailable: unavailable.stages[0].ai.at(-1).status, lateReplyRestored: false,
    firstBeforeAI: afterHelp.stages[0].first, firstAfterAI: afterHelp.stages[0].afterHelp };

  const local = { id: afterHelp.id, conflictText: '다른 브라우저에서 적은 근거' };
  const oldExport = await page.evaluate(id => ({
    format: 'orbit-practice/1', latest: id,
    sessions: JSON.parse(localStorage.getItem('orbit.practice.v1.case.' + id)).sessions,
    legacy: { format: 'orbit-paths/1', records: [] },
  }), '18-10');
  await page.getByRole('link', { name: '내 지도', exact: true }).click();
  const importArchive = archive => page.locator('#import').setInputFiles({
    name: 'Orbit.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(archive)),
  });
  await importArchive(oldExport);
  await page.getByText('이미 가진 기록이에요.').waitFor();
  oldExport.sessions.find(row => row.id === local.id).stages[0].note = local.conflictText;
  await importArchive(oldExport);
  await page.getByText(/같은 실전 ID에 다른 판단/).waitFor();
  assert.equal((await active(page, '18-10')).stages[0].note, afterHelp.stages[0].note);

  if (process.env.ORBIT_BASELINE_HTML) {
    const before = await browser.newPage();
    for (const [width, height] of [[320, 780], [390, 844], [850, 902], [1440, 900]]) {
      await before.setViewportSize({ width, height });
      await before.goto(pathToFileURL(process.env.ORBIT_BASELINE_HTML).href);
      await practice(before);
      await saveShot('기준본-첫-화면-' + width, before);
    }
    await before.close();
  }
  const binary = await chromium.launch({ channel: 'chrome' });
  proof.chrome = binary.version();
  await binary.close();
  proof.profile = profile;
  assert.deepEqual(errors, []);
  proof.pageErrors = errors;
  await writeFile(join(output, '1차-Chrome-검증.json'), JSON.stringify(proof, null, 2) + '\n');
  console.log('분리 Chrome 프로필 · 자정 재개 · 힌트 기록 · 216건 탐색 복귀 · 299/300/301/479ms · 같은 조건 · AI 중단/실패 · JSON 중복/충돌');
} finally {
  await browser.close();
}
