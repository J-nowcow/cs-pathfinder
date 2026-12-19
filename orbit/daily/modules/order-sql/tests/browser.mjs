import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { firstQuery } from '../src/model.js';

const { chromium } = createRequire(process.env.ORBIT_SQL_DEPENDENCIES || import.meta.url)('playwright');
const root = new URL('../', import.meta.url);
const local = process.env.ORBIT_SQL_PREVIEW ?? 'http://127.0.0.1:48763';
const file = new URL('Orbit-주문-SQL.html', root).href;
const report = [];
const errors = [];
const browser = await chromium.launch({ channel: 'chrome' });
const code = '.osl-editor';
const status = '.osl-status';
const record = (test, detail = true) => {
  report.push({ test, detail });
  console.log(test, detail);
};

async function page(context, input) {
  const tab = await context.newPage();
  tab.on('pageerror', error => errors.push(String(error)));
  tab.on('console', message => {
    if (message.type() === 'error' && !message.text().startsWith('SQLite3Error:')) errors.push(message.text());
  });
  await tab.goto(input);
  return tab;
}
const inspect = tab => tab.locator(status).textContent();
async function run(tab, control = '[data-run]') {
  await tab.locator(control).click();
  await tab.waitForFunction(() => document.querySelector('[data-stop]').disabled);
  return inspect(tab);
}
const resultHeading = tab => tab.locator('.osl-output h3').textContent();
const shot = (tab, name) => tab.screenshot({ path: fileURLToPath(new URL('화면/' + name + '.png', root)), animations: 'disabled' });

try {
  record('Chrome 버전', browser.version());
  const context = await browser.newContext({ viewport: { width: 1440, height: 980 }, acceptDownloads: true,
    permissions: ['clipboard-read', 'clipboard-write'] });
  const tab = await page(context, local + '/');
  const workerUrls = [];
  tab.on('worker', worker => workerUrls.push(worker.url()));
  const unexpectedRequests = [];
  tab.on('request', request => {
    if (/^https?:/.test(request.url()) && request.url() !== local + '/') unexpectedRequests.push(request.url());
  });
  assert.equal(await tab.locator('.osl-output').textContent(), '');
  assert.equal(await tab.locator('[data-ai]').count(), 0);
  assert.equal(await tab.locator('.osl-hint').isVisible(), false);
  assert.equal(await tab.locator('.osl-condition option:disabled').count(), 3);
  assert.equal(workerUrls.length, 0);
  assert.equal(tab.workers().length, 0);
  record('첫 진입에서 워커·결과·제안·새 자료 가림');

  await tab.locator(code).focus();
  await tab.keyboard.press('Control+Enter');
  await tab.waitForFunction(() => document.querySelector('.osl-output h3'));
  assert.equal(await resultHeading(tab), '1쪽 · 20행, 주문 3건');
  const flags = tab.locator('.osl-output > .osl-table');
  assert.match(await flags.locator('tbody tr').last().textContent(), /상품 잘림.*여러 쪽에 걸침/);
  assert.match(await tab.locator('.osl-first-difference').textContent(), /3번 주문은 상품 6행 중 3행만.*상품 1~3번.*빠진 상품은 4~6번/);
  await tab.getByRole('button', { name: '2쪽 1행에서 이어 보기' }).click();
  assert.equal(await resultHeading(tab), '2쪽 · 20행, 주문 6건');
  assert.match(await tab.locator('.osl-output > .osl-table').locator('tbody tr').first().textContent(), /다른 쪽 주문/);
  assert.equal(await tab.locator('tr.osl-traced td').first().textContent(), '1');
  await tab.locator('[data-page="0"]').click();
  record('실제 첫 실패와 페이지 경계', await resultHeading(tab));

  await tab.locator('[data-hint]').click();
  assert.equal(await tab.locator('.osl-hint li').count(), 1);
  await tab.locator('[data-hint]').click();
  await tab.locator('[data-hint]').click();
  assert.equal(await tab.locator('.osl-hint li').count(), 3);
  for (const condition of ['1', '2', '3']) {
    await tab.locator('.osl-condition').selectOption(condition);
    assert.equal(await tab.locator('.osl-output').textContent(), '');
    const observed = await run(tab);
    assert.equal(observed, condition === '3' ? '검산에서 차이를 찾았어요.' : '세 쪽이 계약을 충족해요.');
  }
  await tab.locator('[data-page="2"]').click();
  assert.equal(await resultHeading(tab), '3쪽 · 20행, 주문 8건');
  assert.match(await tab.locator('.osl-comparison').textContent(), /13행에서 세 쪽 통과.*검산 차이.*20 → 21행.*20 → 20행/);
  const clipped = tab.locator('.osl-output details').filter({ hasText: '상품이 잘린 주문' });
  await clipped.locator('summary').click();
  assert.equal(await clipped.locator('tbody tr td').nth(1).textContent(), '14');
  await shot(tab, '1440-마지막-한-상품');
  record('동일 SQL로 한 품목·13행 통과, 14행에서 상품 하나 누락');

  const current = firstQuery + '\n-- 한글 편집과 붙여넣기';
  await tab.evaluate(sql => navigator.clipboard.writeText(sql), current);
  await tab.locator(code).focus();
  await tab.keyboard.press('Meta+A');
  await tab.keyboard.press('Meta+V');
  if (await tab.locator(code).inputValue() !== current) {
    await tab.keyboard.press('Control+A');
    await tab.keyboard.press('Control+V');
  }
  assert.equal(await tab.locator(code).inputValue(), current);
  const cdp = await context.newCDPSession(tab);
  await cdp.send('Input.imeSetComposition', { text: '한글', selectionStart: 2, selectionEnd: 2 });
  await cdp.send('Input.insertText', { text: '한글' });
  assert.equal(await tab.locator(code).inputValue(), current + '한글');
  record('Chrome 클립보드와 한글 조합 입력');

  await tab.locator(code).fill(current);
  await tab.locator('.osl-condition').selectOption('0');
  await run(tab);
  await tab.locator('[data-page="1"]').click();
  await tab.locator('.osl-ai > summary').click();
  for (const source of ['A', 'B']) {
    await tab.locator('.osl-ai-list > details > summary').nth(source === 'A' ? 0 : 1).click();
  }
  const proposals = [];
  for (const condition of ['0', '1', '2', '3', '4']) {
    await tab.locator('.osl-condition').selectOption(condition);
    for (const source of ['A', 'B']) {
      const result = await run(tab, '[data-ai="' + source + '"]');
      const expected = condition === '4' && source === 'B' ? '검산에서 차이를 찾았어요.' : '세 쪽이 계약을 충족해요.';
      assert.equal(result, 'Gemini 제안 ' + source + ' · ' + expected);
      assert.equal(await tab.locator(code).inputValue(), current);
      assert.equal(await tab.locator('.osl-condition').inputValue(), condition);
      await tab.locator('[data-page="0"]').click();
      const resultRows = await tab.locator('.osl-output > .osl-table tbody').innerText();
      if (condition === '4') assert.equal(/\b21\b/.test(resultRows), source === 'B');
      const firstPage = await resultHeading(tab);
      if (condition === '4' && source === 'B') {
        assert.match(await tab.locator('.osl-first-difference').textContent(), /21번은 2쪽 주문인데 1쪽에 들어왔어요.*결과 20행/);
        assert.match(await tab.locator('.osl-whose pre').textContent(), /DENSE_RANK/);
        await shot(tab, '1440-Gemini-B-취소-주문');
        await tab.getByRole('button', { name: '1쪽 20행 보기' }).click();
        assert.equal(await tab.locator('tr.osl-traced td').nth(1).textContent(), '21');
        await tab.getByRole('button', { name: '2쪽 계약 보기' }).click();
        assert.match(await tab.locator('.osl-output').textContent(), /빠진 주문 21번/);
      }
      await tab.locator('[data-mine]').click();
      assert.equal(await tab.locator('[data-page="1"]').getAttribute('aria-pressed'), 'true');
      proposals.push({ condition, source, verdict: expected, firstPage, minePreserved: true, minePage: 2 });
    }
  }
  assert.match(await tab.locator('.osl-changed').innerText(), /20번 주문도 1쪽에서 한 자리/);
  record('실제 Gemini 두 제안의 다섯 원장 검산과 페이지 격리', proposals);

  await tab.locator('.osl-condition').selectOption('0');
  await tab.locator(code).fill('UPDATE orders SET order_id = 50 WHERE order_id = 1');
  assert.match(await run(tab), /읽기 전용/);
  await tab.locator(code).fill('SELECT 1; SELECT 2');
  assert.match(await run(tab), /하나만/);
  await tab.locator(code).fill('SELECT * FROM missing_table');
  assert.match(await run(tab), /no such table/);
  await tab.locator('[data-page="0"]').click();
  await tab.locator(code).fill('SELECT order_id,item_no FROM order_items WHERE order_id <= 20 UNION ALL SELECT order_id,item_no FROM order_items WHERE order_id = 1 ORDER BY order_id DESC,item_no');
  assert.match(await run(tab), /차이/);
  assert.match(await tab.locator('.osl-output > .osl-table').textContent(), /중복 상품/);
  assert.match(await tab.locator('.osl-output > .osl-table').textContent(), /순서/);
  await tab.locator('[data-page="1"]').click();
  await tab.locator(code).fill('SELECT \'<em>unsafe markup</em>\' AS order_id, 1 AS item_no');
  assert.match(await run(tab), /차이/);
  assert.equal(await tab.locator('.osl-output em').count(), 0);
  assert.match(await tab.locator('.osl-output').textContent(), /<em>unsafe markup<\/em>/);
  await tab.locator(code).fill('SELECT a.order_id, b.item_no FROM orders a CROSS JOIN order_items b');
  assert.match(await run(tab), /300행/);
  const slow = 'WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x + 1 FROM n WHERE x < 1000000000) SELECT max(x) AS order_id, 1 AS item_no FROM n';
  await tab.locator(code).fill(slow);
  await tab.locator('[data-run]').click();
  await tab.locator('[data-stop]').click();
  assert.match(await inspect(tab), /중단했어요/);
  await tab.locator(code).fill(firstQuery);
  assert.match(await run(tab), /차이/);
  await tab.locator(code).fill(slow);
  assert.match(await run(tab), /3초|시간 한도/);
  await tab.locator(code).fill(current);
  assert.match(await run(tab), /차이/);
  record('읽기 전용·단일문·오류·결과 이스케이프·행 한도·시간 제한·중단 후 정상 실행');

  await tab.locator('.osl-save > summary').click();
  await tab.locator('[data-save]').click();
  const [download] = await Promise.all([tab.waitForEvent('download'), tab.locator('[data-export]').click()]);
  const draft = JSON.parse(await readFile(await download.path(), 'utf8'));
  assert.equal(draft.sql, current);
  await tab.reload();
  assert.equal(await tab.locator(code).inputValue(), current);
  assert.equal(await tab.locator('[data-page="1"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await tab.locator('.osl-output').textContent(), '');
  await tab.locator(code).fill('SELECT 0');
  await tab.locator('.osl-file').setInputFiles(await download.path());
  assert.equal(await tab.locator(code).inputValue(), current);
  await tab.locator('.osl-file').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
  assert.match(await inspect(tab), /전용 파일을 열 수 없어요/);
  assert.equal(await tab.locator(code).inputValue(), current);
  assert.deepEqual(unexpectedRequests, []);
  assert.ok(workerUrls.every(url => url.startsWith('blob:')));
  record('별도 SQL 파일 저장과 열기, 로컬 복원, 실행 중 HTTP 요청 0건');
  await context.close();

  const offlineContext = await browser.newContext({ offline: true, viewport: { width: 1440, height: 980 } });
  for (const width of [320, 390, 850, 1440]) {
    const offline = await page(offlineContext, file);
    const outbound = [];
    offline.on('request', request => { if (/^https?:/.test(request.url())) outbound.push(request.url()); });
    await offline.setViewportSize({ width, height: 900 });
    await shot(offline, width + '-첫-진입');
    assert.match(await run(offline), /차이/);
    assert.equal(await resultHeading(offline), '1쪽 · 20행, 주문 3건');
    const hasOverflow = await offline.locator('.orbit-sql').evaluate(dialog => dialog.scrollWidth > dialog.clientWidth);
    assert.equal(hasOverflow, false);
    assert.deepEqual(outbound, []);
    await shot(offline, width + '-첫-실행');
    if (width === 390) {
      await offline.locator('.osl-save > summary').click();
      await offline.locator(code).fill(firstQuery + '\n-- 파일 열기 상태 복원');
      await offline.locator('[data-save]').click();
      await offline.reload();
      assert.match(await offline.locator(code).inputValue(), /파일 열기 상태 복원/);
      await offline.evaluate(() => localStorage.removeItem('orbit.sql.draft.v1'));
    }
    if (width === 850) {
      const explain = offline.locator('.osl-output details').filter({ hasText: 'SQLite 실행계획' });
      await explain.locator('summary').click();
      assert.match(await explain.innerText(), /3\.55\.0.*EXPLAIN QUERY PLAN/);
      assert.match(await explain.innerText(), /SCAN|SEARCH/);
      await explain.locator('summary').evaluate(row => row.scrollIntoView({ block: 'start' }));
      await shot(offline, '850-실행계획');
    }
    await offline.close();
  }
  record('Chrome file:// 오프라인 · 320, 390, 850, 1440px 첫 화면 및 실제 조회');
  await offlineContext.close();

  const host = await browser.newContext({ viewport: { width: 850, height: 860 }, acceptDownloads: true });
  const integration = await page(host, local + '/integrated?case=02-06');
  const entry = integration.locator('[data-px=order-sql]');
  await entry.waitFor();
  const originalAction = integration.locator('#plan-mode');
  await originalAction.selectOption('orders');
  await integration.locator('form.px-control button[type="submit"], #px-controls button[type="submit"], form button[type="submit"]').first().click();
  const originalPage = integration.locator('#probe-probe');
  await originalPage.selectOption('1');
  const onEntry = await entry.evaluate(element => {
    element.focus();
    const top = Math.max(0, element.getBoundingClientRect().top + scrollY - 50);
    window.scrollTo(0, top);
    return scrollY;
  });
  await integration.keyboard.press('Enter');
  assert.equal(await integration.locator('[data-page="1"]').getAttribute('aria-pressed'), 'true');
  await integration.locator(code).fill(slow + '\n-- SQL 전용 마커');
  await integration.locator('[data-run]').click();
  await integration.locator('[data-stop]').click();
  await integration.keyboard.press('Escape');
  await integration.locator('.orbit-sql').waitFor({ state: 'detached' });
  assert.equal(await originalPage.inputValue(), '1');
  assert.equal(await originalAction.inputValue(), 'orders');
  assert.equal(await integration.evaluate(() => scrollY), onEntry);
  assert.equal(await entry.evaluate(element => element === document.activeElement), true);
  await entry.click();
  assert.match(await integration.locator(code).inputValue(), /SQL 전용 마커/);
  await integration.locator('[data-example]').click();
  await run(integration);
  await shot(integration, '850-본편-연동');
  await integration.locator('[data-close]').click();
  await integration.goto(local + '/integrated?view=records');
  const [journal] = await Promise.all([integration.waitForEvent('download'), integration.locator('[data-px=export]').click()]);
  const savedJournal = await readFile(await journal.path(), 'utf8');
  assert.doesNotMatch(savedJournal, /SQL 전용 마커|orbit-sql-draft|order_items/);
  await integration.goto(local + '/integrated?case=18-10');
  assert.equal(await integration.locator('[data-px=order-sql]').count(), 0);
  await integration.locator('form button[type="submit"]').first().click();
  assert.equal(await integration.locator('#px-result-title').count(), 1);
  record('본편 왕복 · 조치·쪽·위치·포커스 복원, 기록 JSON 격리, 다른 실전 실행');
  await host.close();

  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await writeFile(new URL('화면/Chrome-관측.json', root), JSON.stringify({ report, errors }, null, 2) + '\n');
}
