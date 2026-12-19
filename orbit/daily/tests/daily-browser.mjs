import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { loadPairs } from '../tools/daily-pairs.mjs';
import { loadManuscripts } from '../tools/daily-manuscripts.mjs';
import { pairId, pairNote } from '../src/daily-model.js';

const clipboardAllowed = process.env.ORBIT_NO_CLIPBOARD !== '1';
const root = process.env.ORBIT_URL ?? 'http://127.0.0.1:57483/orbit/paths';
const practiceEdition = process.env.ORBIT_DAILY_IN_PRACTICE === '1';
const evidence = process.env.ORBIT_EVIDENCE ?? await mkdtemp(join(tmpdir(), 'orbit-daily-browser-'));
await mkdir(evidence, { recursive: true });
const catalog = await loadManuscripts(process.env.ORBIT_DAILY_MANUSCRIPTS ?? fileURLToPath(new URL('../manuscripts', import.meta.url)),
  { complete: process.env.ORBIT_DAILY_COMPLETE === '1' });
const pairNotes = await loadPairs(process.env.ORBIT_DAILY_CONNECTIONS ?? fileURLToPath(new URL('../원리연결.md', import.meta.url)),
  catalog, { complete: process.env.ORBIT_DAILY_PAIRS_COMPLETE === '1' });
const first = catalog[0];
assert.equal(first.id, '01-01');
const second = catalog[1];
const browser = await chromium.launch({ channel: 'chrome' });
const errors = [];
const verified = [];
const snapshot = (page, name, fullPage = false) => page.screenshot({ path: join(evidence, name + '.png'), fullPage, animations: 'disabled' });
const watch = page => {
  page.setDefaultTimeout(8000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  return page;
};
const title = (page, incident) => page.getByRole('heading', { name: incident.title, exact: true }).waitFor();
const choices = page => page.getByRole('radio', { name: /./ });
const field = (page, i) => page.locator('#daily-observation-' + i);
const prompt = (page, note) => page.locator('#daily-pair p').filter({ hasText: note.prompt });
const act = (page, action) => page.locator('[data-daily="' + action + '"]');
const footer = page => page.locator('#daily-next summary');
const tab = (page, name) => page.getByRole('navigation').getByRole('link', { name, exact: true });
const journal = page => page.evaluate(() => Object.entries(localStorage).filter(([key]) => key.startsWith('orbit.paths.v1.event.'))
  .map(([, value]) => JSON.parse(value)).filter(entry => entry.kind === 'daily-attempt')
  .sort((a, b) => a.at - b.at || a.id.localeCompare(b.id)));
const noOverflow = async page => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

try {
  const origin = new URL(root).origin;
  const defaults = watch(await browser.newPage());
  for (const entry of [origin + '/', origin + '/updated.html', root, origin + '/Orbit-Daily.html']) {
    assert.equal((await defaults.goto(entry)).status(), 200);
    const startsInPractice = practiceEdition && ['/', '/Orbit-Practice.html'].includes(new URL(entry).pathname);
    if (startsInPractice) {
      await defaults.locator('main[data-page="practice"] h1').waitFor();
      await defaults.getByRole('link', { name: '오늘', exact: true }).click();
    }
    await title(defaults, first);
    assert.equal(new URL(defaults.url()).hash, startsInPractice ? '#/today' : '');
  }
  await defaults.goto(root + '#/first');
  await defaults.locator('#shift-time').waitFor();
  await defaults.close();
  verified.push(practiceEdition ? '통합 주소의 실전에서 오늘 추천으로 이동했어요. 명시적 #/first는 공연 예매.'
    : 'HTTP /, /updated.html, /orbit/paths, /Orbit-Daily.html 기본 진입은 오늘의 사건. 명시적 #/first는 공연 예매.');

  for (const [label, width, height] of [['wide', 1440, 1000], ['split', 850, 902], ['mobile', 390, 844], ['small', 320, 780]]) {
    const page = watch(await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: width < 500, hasTouch: width < 500 }));
    await page.goto(root + '#/today');
    await title(page, first);
    await noOverflow(page);
    assert.equal(await page.locator('h1').count(), 1);
    assert.ok(await page.locator('.daily-fiction').getByText('가상 사례', { exact: true }).isVisible());
    assert.equal(await tab(page,'사건').innerText(), '사건');
    assert.equal(await page.locator('main .btn.primary').count(), 1);
    assert.equal(await page.locator('.daily-experiment').count(), 0);
    assert.equal(await page.getByText(first.observations[first.clue].detail, { exact: true }).count(), 0);
    await snapshot(page, '첫화면-' + label);
    if (width < 500) {
      await field(page, 0).tap();
      await page.locator('.daily-timing').waitFor();
      await noOverflow(page);
      await field(page, 1).tap();
      await noOverflow(page);
      assert.equal(await page.locator('.daily-pool li').count(), 8);
      await snapshot(page, '관찰-' + label, true);
    }
    await page.close();
  }
  verified.push('Chrome 1440×1000, 850×902 DPR2, 390×844, 320×780. 모바일 터치로 관찰 펼치기와 연결 그림 8칸.');

  const context = await browser.newContext({ viewport: { width: 850, height: 902 }, deviceScaleFactor: 2,
    timezoneId: 'Asia/Seoul', permissions: clipboardAllowed ? ['clipboard-read', 'clipboard-write'] : [] });
  const page = watch(await context.newPage());
  await page.clock.install({ time: new Date('2026-12-19T14:58:00Z') });
  await page.goto(root + '#/today');
  await title(page, first);
  await field(page, 0).press('Enter');
  assert.equal(await field(page, 0).getAttribute('aria-expanded'), 'true');
  assert.match(await page.locator('.daily-timing').innerText(), /1,180ms[\s\S]*8ms[\s\S]*2ms/);
  await page.reload();
  await title(page, first);
  assert.equal(await field(page, 0).getAttribute('aria-expanded'), 'true');
  assert.equal(await field(page, 1).getAttribute('aria-expanded'), 'false');
  await field(page, 1).press('Space');
  await page.locator('[data-daily="clue"][data-option="1"]').press('Enter');
  await choices(page).nth((first.answer + 1) % 3).check();
  const browseY = await page.evaluate(() => scrollY);
  await tab(page, '사건').evaluate(el=>el.focus({preventScroll:true}));
  await page.keyboard.press('Enter');
  await page.getByRole('heading', { name: '사건 216건', exact: true }).waitFor();
  assert.equal(await page.locator('#daily-list li > a:first-child').count(), catalog.length);
  await page.goBack();
  await title(page, first);
  assert.ok(Math.abs(await page.evaluate(() => scrollY) - browseY) <= 5);
  assert.equal(await choices(page).nth((first.answer + 1) % 3).isChecked(), true);
  assert.equal(await page.locator('[data-daily="clue"][data-option="1"]').getAttribute('aria-pressed'), 'true');
  assert.equal(new URL(page.url()).hash, '#/today');
  await footer(page).click();
  if (clipboardAllowed) {
    await act(page, 'copy').click();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    assert.match(copied, /1,180ms/);
    assert.ok(copied.includes(first.title));
    assert.ok(!copied.includes(first.choices[first.answer].feedback));
  }
  const previousY = await page.evaluate(() => scrollY);
  await act(page, 'related').click();
  await page.getByRole('heading', { name: '커넥션 풀을 사용하는 이유는 무엇인가?' }).waitFor();
  await page.locator('[data-do="daily-return"]').click();
  await title(page, first);
  assert.equal(await field(page, 0).getAttribute('aria-expanded'), 'true');
  assert.equal(await field(page, 1).getAttribute('aria-expanded'), 'true');
  assert.equal(await page.locator('[data-daily="clue"][data-option="1"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await choices(page).nth((first.answer + 1) % 3).isChecked(), true);
  assert.ok(Math.abs(await page.evaluate(() => scrollY) - previousY) <= 5);
  await act(page, 'related').click();
  await page.getByRole('heading', { name: '커넥션 풀을 사용하는 이유는 무엇인가?' }).waitFor();
  await page.goBack();
  await title(page, first);
  assert.equal(await field(page, 0).getAttribute('aria-expanded'), 'true');
  assert.equal(await act(page, 'related').evaluate(node => document.activeElement === node), true);
  await act(page, 'related').click();
  await page.getByRole('button', { name: '이 조건으로 실험 열기' }).click();
  await page.waitForURL('**#/case/database');
  await page.locator('#request').waitFor();
  await page.locator('[data-do="daily-return"]').click();
  await title(page, first);
  assert.equal(await field(page, 0).getAttribute('aria-expanded'), 'true');
  assert.equal(await choices(page).nth((first.answer + 1) % 3).isChecked(), true);
  await snapshot(page, '01-01-관찰과판단', true);
  await page.evaluate(() => {
    const form = document.querySelector('#daily-judgment');
    form.requestSubmit();
    form.requestSubmit();
  });
  await page.locator('#daily-result').waitFor();
  assert.equal((await journal(page)).length, 1);
  assert.ok(await page.getByText('결정적인 근거를 찾았어요.').isVisible());
  await page.locator('#daily-pair summary').click();
  if (pairNotes['01-01']) {
    assert.ok(await page.locator('#daily-pair').getByText(pairNotes['01-01'].explanation, { exact: true }).isVisible());
    assert.ok(await prompt(page, pairNotes['01-01']).isVisible());
  }
  await act(page, 'pair').click();
  await title(page, second);
  assert.equal(await page.locator('#daily-pair').count(), 0);
  assert.equal(await page.getByText(second.choices[second.answer].feedback, { exact: true }).count(), 0);
  await page.locator('[data-do="daily-return"]').click();
  await title(page, first);
  assert.equal(await page.locator('#daily-pair').evaluate(node => node.open), true);
  await snapshot(page, '짝-원리와-다음-사건', true);

  assert.ok(await page.getByText('이 조치로는 목표를 이루기 어려워요.').isVisible());
  await page.locator('[data-plan="hold"]').click();
  await page.locator('[data-plan="defer"]').click();
  const parameters = page.locator('#daily-file-at');
  const results = () => page.locator('.daily-experiment tbody td').allTextContents();
  assert.deepEqual(await results(), ['1,180ms', '1,190ms', '1,180ms', '0ms', '10ms', '1,180ms']);
  await snapshot(page, '01-01-복기와모형비교', true);
  await parameters.fill('0');
  assert.deepEqual(await results(), ['—', '—', '—', '—', '—', '—']);
  await page.locator('[data-plan="hold"]').click();
  await page.locator('[data-plan="defer"]').click();
  assert.deepEqual(await results(), ['10ms', '20ms', '10ms', '10ms', '20ms', '10ms']);
  await parameters.fill('5');
  await page.locator('[data-plan="hold"]').click();
  await page.locator('[data-plan="defer"]').click();
  assert.deepEqual(await results(), ['15ms', '25ms', '15ms', '0ms', '10ms', '18ms']);
  await snapshot(page, '01-01-모형-5ms', true);
  const firstAttempts = await journal(page);
  await page.locator('[data-plan="defer"]').click();
  assert.match(await page.locator('#status').innerText(), /결제 대기 0ms/);
  await act(page, 'pair').evaluate(node => node.click());
  await title(page, second);
  assert.equal(await page.locator('#status').isVisible(), false);
  assert.equal(await page.locator('#status').textContent(), '');
  await field(page, 0).click();
  await choices(page).nth(second.answer).check();
  await page.locator('[data-do="daily-return"]').click();
  await title(page, first);
  assert.deepEqual(await results(), ['15ms', '25ms', '15ms', '0ms', '10ms', '18ms']);
  assert.deepEqual(await journal(page), firstAttempts);
  await act(page, 'pair').evaluate(node => node.click());
  await title(page, second);
  assert.equal(await field(page, 0).getAttribute('aria-expanded'), 'true');
  assert.equal(await choices(page).nth(second.answer).isChecked(), true);
  await page.locator('[data-do="daily-return"]').click();
  await title(page, first);
  verified.push('01-01의 5ms 비교 알림은 짝 사건으로 이동할 때 사라짐. 첫 시도, 비교표와 짝 사건 초안을 그대로 복원.');
  await parameters.fill('2001');
  await page.locator('[data-plan="hold"]').click();
  await page.getByText('0~2,000 사이의 정수를 입력하세요.').waitFor();
  assert.deepEqual(await results(), ['—', '—', '—', '—', '—', '—']);
  await parameters.fill('2000');
  await page.locator('[data-plan="hold"]').click();
  await page.locator('[data-plan="defer"]').click();
  assert.deepEqual(await results(), ['2,010ms', '2,020ms', '2,010ms', '0ms', '10ms', '2,010ms']);
  await page.setViewportSize({ width: 320, height: 780 });
  await noOverflow(page);
  await page.setViewportSize({ width: 850, height: 902 });
  await act(page, 'retry').click();
  await choices(page).nth(first.answer).check();
  await page.locator('#daily-submit').click();
  await page.getByText('목표에 맞는 조치예요.').waitFor();
  assert.match(await page.locator('#daily-result').innerText(), /표시한 자료가 없어요/);
  assert.equal((await journal(page)).length, 2);
  await page.getByText('첫 시도 다시 보기').click();
  assert.ok(await page.getByText('이 조치로는 목표를 이루기 어려워요.').isVisible());
  verified.push('키보드 조사와 표시, 한 자료만 열고 새로고침, 복사용 내용의 정답 해설 제외, Pathfinder 질문과 상담 DB 실험에서 초점·스크롤·선택 복원, 중복 제출, 두 축의 판정과 첫 시도 보존, 모형의 기본·0·5·2,000ms 및 잘못된 2,001ms 입력.');

  await page.clock.setFixedTime(new Date('2026-12-19T15:02:00Z'));
  await title(page, first);
  await page.reload();
  await title(page, first);
  await tab(page, '오늘').click();
  await title(page, second);
  assert.match(await page.locator('.daily-reason').innerText(), /어제/);
  await page.goto(root + '#/daily/01-04');
  await title(page, catalog[3]);
  await field(page, 0).click();
  await tab(page, '오늘').click();
  await title(page, second);
  await tab(page,'사건').click();
  await page.locator('#daily-search').fill(catalog[3].keyword);
  await page.locator('#daily-filter').selectOption('unplayed');
  await page.locator('#daily-case-'+catalog[3].id).click();
  assert.equal(await field(page, 0).getAttribute('aria-expanded'), 'true');
  await tab(page, '내 지도').click();
  await page.getByRole('heading', { name: '조사와 판단' }).waitFor();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '기록 내보내기' }).click()]);
  const backup = join(evidence, '브라우저-시험기록.json');
  await download.saveAs(backup);
  const data = JSON.parse(await readFile(backup, 'utf8'));
  assert.equal(data.format, practiceEdition?'orbit-practice/1':'orbit-paths/1');
  assert.equal((practiceEdition?data.legacy:data).records.filter(entry => entry.kind === 'daily-attempt').length, 2);
  verified.push('판단 뒤 짝 사건과 원리 보기, 짝의 정답 해설 비노출, 원래 사건과 펼침 상태 복원.');
  verified.push('공통 사건 탭에서 브라우저 뒤로 가기로 같은 추천, 선택, 근거와 위치 복원.');
  verified.push('서울 자정에 진행 유지, 명시적으로 오늘을 열면 다음 날 복습 짝, 수동 이동 후 당일 추천 고정, 분야·검색·미풀이 및 내 지도 이어하기.');

  const other = watch(await browser.newPage());
  await other.goto(root + '#/map');
  await other.locator('#import').setInputFiles(backup);
  await other.getByRole('link', { name: first.title }).click();
  await title(other, first);
  await other.getByText('첫 시도 다시 보기').click();
  assert.ok(await other.getByText('이 조치로는 목표를 이루기 어려워요.').isVisible());
  await footer(other).click();
  if (clipboardAllowed) {
    await act(other, 'copy').click();
    if (await other.locator('.daily-copy').count()) await other.locator('.daily-copy').getByRole('button', { name: '닫기' }).click();
  }
  verified.push('내보낸 기록을 별도 브라우저 프로필로 가져와 최근 판단과 첫 판단 복원.');

  const migrated = watch(await browser.newPage());
  const sample = catalog.filter(item => ['01-03', '02-02', '03-02', '06-11', '16-02'].includes(item.id));
  const olderRecords = [];
  for (const incident of sample) {
    const pos = incident.observations.findIndex((_, i) => i !== incident.clue && (incident.id === '06-11'
      || incident.previousObservationOrder.indexOf(incident.observationOrder[i]) !== i));
    assert.ok(pos >= 0);
    const oldPosition = incident.previousObservationOrder.indexOf(incident.observationOrder[pos]);
    await migrated.goto(root + '#/daily/' + incident.id);
    await title(migrated, incident);
    await migrated.evaluate(({ id, offset, answer }) => localStorage.setItem('orbit.daily.v1.draft.' + id,
      JSON.stringify({ layout: 2, opened: [offset], expanded: [offset], clue: offset, choice: answer, retry: null, position: 0 })),
    { id: incident.id, offset: oldPosition, answer: incident.answer });
    await migrated.reload();
    await title(migrated, incident);
    assert.equal(await field(migrated, pos).getAttribute('aria-expanded'), 'true');
    assert.ok(await field(migrated, pos).getByText(incident.observations[pos].name, { exact: true }).isVisible());
    assert.equal(await migrated.locator('[data-daily="clue"][data-option="' + pos + '"]').getAttribute('aria-pressed'), 'true');
    assert.equal(await choices(migrated).nth(incident.answer).isChecked(), true);
    olderRecords.push({ id: '00000000-0000-4000-8000-0000000000' + String(olderRecords.length + 1).padStart(2, '0'),
      at: Date.parse('2026-12-19'), kind: 'daily-attempt', data: { layout: 2,
        caseId: incident.id, day: '2026-12-19', opened: [oldPosition], clue: oldPosition, choice: incident.answer } });
  }
  if (olderRecords.length) {
    await migrated.goto(root + '#/map');
    await migrated.locator('#import').setInputFiles({ name: 'orbit-layout-2.json', mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ format: 'orbit-paths/1', records: olderRecords })) });
    await migrated.getByText(olderRecords.length + '건을 가져왔어요.', { exact: true }).waitFor();
    for (const [i, item] of sample.entries()) {
      await migrated.goto(root + '#/daily/' + item.id);
      await title(migrated, item);
      const saved = olderRecords[i].data.clue;
      const retained = item.observations[item.observationOrder.indexOf(item.previousObservationOrder[saved])];
      assert.ok(await migrated.getByText('내가 표시한 자료 · ' + retained.name, { exact: true }).isVisible());
      assert.ok(await migrated.getByText('목표에 맞는 조치예요.', { exact: true }).isVisible());
      if (item.id === '06-11') {
        await footer(migrated).click();
        await act(migrated, 'related').click();
        await migrated.getByRole('heading', { name: '단계마다 타임아웃을 5초씩 주면 무엇이 잘못되는가?' }).waitFor();
        await migrated.locator('[data-do="daily-return"]').click();
        await title(migrated, item);
        assert.ok(await migrated.getByText('내가 표시한 자료 · ' + retained.name, { exact: true }).isVisible());
      }
      if (item.id === '16-02') {
        assert.equal(await act(migrated, 'search').count(), 0);
        await migrated.locator('#daily-pair summary').click();
        assert.ok(await prompt(migrated, pairNote(item.id, pairNotes)).isVisible());
        await act(migrated, 'pair').click();
        await title(migrated, catalog.find(entry => entry.id === '16-01'));
        await migrated.locator('[data-do="daily-return"]').click();
        await title(migrated, item);
        assert.equal(await migrated.locator('#daily-pair').evaluate(node => node.open), true);
      }
    }
    assert.deepEqual((await journal(migrated)).map(row => row.data), olderRecords.map(row => row.data));
    verified.push('01-03, 02-02, 03-02, 06-11, 16-02의 layout 2 초안과 기록에서 펼친 자료, 고른 근거와 조치를 복원. 06-11 질문과 16-02 짝 사건을 방문한 뒤 복기 상태 복원.');
  }
  await migrated.close();

  const failed = watch(await browser.newPage());
  await failed.goto(root + '#/today');
  await title(failed, first);
  await failed.evaluate(() => {
    window.orbitFailTest = true;
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (window.orbitFailTest && /^(orbit\.daily|orbit\.paths\.v1\.event)/.test(key)) throw new DOMException('blocked', 'QuotaExceededError');
      original.call(this, key, value);
    };
  });
  await field(failed, 0).click();
  await choices(failed).nth(first.answer).check();
  await failed.locator('#daily-submit').click();
  await failed.getByText('판단을 저장하지 못했어요.', { exact: false }).waitFor();
  assert.equal((await journal(failed)).length, 0);
  assert.equal(await choices(failed).nth(first.answer).isChecked(), true);
  await failed.evaluate(() => { window.orbitFailTest = false; });
  await act(failed, 'save').click();
  await failed.locator('#daily-submit').click();
  await failed.locator('#daily-result').waitFor();
  assert.equal((await journal(failed)).length, 1);
  verified.push('저장 실패 뒤 선택과 관찰을 유지하고 다시 저장. 실패한 판단은 기록에 0건, 복구한 시도는 1건.');

  const concurrent = await browser.newContext({ timezoneId: 'America/Los_Angeles' });
  const pages = await Promise.all([concurrent.newPage(), concurrent.newPage()]);
  await Promise.all(pages.map(async current => {
    watch(current);
    await current.clock.setFixedTime(new Date('2026-12-19T07:30:00Z'));
    await current.goto(root + '#/today');
    await title(current, first);
  }));
  assert.ok(await pages[0].evaluate(() => localStorage.getItem('orbit.daily.v1.day.2026-12-18')));
  assert.equal(await pages[0].evaluate(() => localStorage.getItem('orbit.daily.v1.day.2026-12-19')), null);
  for (const current of pages) await choices(current).nth(first.answer).check();
  await Promise.all(pages.map(current => current.locator('#daily-submit').click()));
  for (const current of pages) await current.locator('#daily-result').waitFor();
  assert.equal((await journal(pages[0])).length, 1);
  await concurrent.close();
  verified.push('로스앤젤레스 날짜로 두 탭의 추천이 일치하고 동시 제출이 1건으로 저장.');

  const searchCase = catalog.find(incident => incident.id === '02-07');
  const retryCase = catalog.find(incident => incident.id === '06-11');
  if (searchCase && retryCase) {
    const casePage = watch(await browser.newPage());
    await casePage.goto(root + '#/daily/' + searchCase.id);
    await title(casePage, searchCase);
    await footer(casePage).click();
    assert.equal(await act(casePage, 'search').innerText(), '질문 검색 · 실행 계획');
    await act(casePage, 'search').click();
    assert.equal(await casePage.locator('#question-search').inputValue(), searchCase.keyword);
    assert.equal(await casePage.locator('#question-count').innerText(), '3개');
    await casePage.locator('[data-do="daily-return"]').click();
    await title(casePage, searchCase);
    await casePage.goto(root + '#/daily/' + retryCase.id);
    await title(casePage, retryCase);
    assert.equal(await act(casePage, 'search').count(), 0);
    assert.equal(await casePage.locator('#daily-pair').count(), 0);
    assert.equal(await casePage.getByText(retryCase.choices[retryCase.answer].feedback, { exact: true }).count(), 0);
    await field(casePage, retryCase.clue).click();
    await act(casePage, 'clue').click();
    await choices(casePage).nth(retryCase.answer).check();
    await footer(casePage).click();
    await act(casePage, 'related').click();
    await casePage.getByRole('heading', { name: '단계마다 타임아웃을 5초씩 주면 무엇이 잘못되는가?' }).waitFor();
    await casePage.locator('[data-do="daily-return"]').click();
    await title(casePage, retryCase);
    assert.equal(await choices(casePage).nth(retryCase.answer).isChecked(), true);
    assert.equal(await act(casePage, 'clue').getAttribute('aria-pressed'), 'true');
    await casePage.close();
    verified.push('02-07의 제목 검색에서 3건을 확인. 06-11은 시간 예산과 관련한 타임아웃 질문을 바로 열고 복귀 뒤 조치와 근거 유지.');
  }

  const probes = [
    ['02-06', '20', /카드 3개 · 빠진 상품 3개/, [
      ['1', /카드 1개 · 빠진 상품 22개/], ['17', /카드 2개 · 빠진 상품 6개/], ['23', /카드 3개 · 빠진 상품 0개/],
    ]],
    ['05-01', '5', /90,000건/, [['1', /210,000건/], ['7', /30,000건[\s\S]*7분 30초/], ['8', /0건[\s\S]*5분/], ['10', /0건[\s\S]*3분/]]],
    ['06-11', '250', /가능한 시도[\s\S]*1회/, [['119', /가능한 시도[\s\S]*0회/], ['120', /가능한 시도[\s\S]*1회/],
      ['300', /가능한 시도[\s\S]*2회/], ['480', /가능한 시도[\s\S]*3회/]]],
    ['09-04', '10', /0.14%[\s\S]*10%[\s\S]*확대 중단/, [['0', /0.04%[\s\S]*0%[\s\S]*중단 기준 미달/],
      ['1', /0.05%[\s\S]*1%[\s\S]*중단 기준 미달/], ['2', /0.06%[\s\S]*2%[\s\S]*확대 중단/], ['100', /1.04%[\s\S]*100%/]]],
  ];
  if (process.env.ORBIT_DAILY_COMPLETE === '1') {
    const copyPage = watch(await browser.newPage({ viewport: { width: 850, height: 902 } }));
    for (const [id, evidenceName, mark] of [['11-01', '응답 순서', true], ['09-04', '시험군', true], ['18-08', '규격 확인', false]]) {
      const incident = catalog.find(item => item.id === id);
      await copyPage.goto(root + '#/daily/' + id);
      await title(copyPage, incident);
      if (mark) {
        const alternate = (incident.clue + 1) % 3;
        await field(copyPage, alternate).click();
        await act(copyPage, 'clue').click();
      }
      await choices(copyPage).nth(incident.answer).check();
      await copyPage.locator('#daily-submit').click();
      await copyPage.getByText('목표에 맞는 조치예요.', { exact: true }).waitFor();
      assert.ok(await copyPage.getByText('결정적인 근거는 ‘' + evidenceName + '’에 있어요.', { exact: true }).isVisible());
      const marked = '내가 표시한 자료 · ' + incident.observations[(incident.clue + 1) % 3].name;
      assert.ok(await copyPage.getByText(mark ? marked : '표시한 자료가 없어요.', { exact: true }).isVisible());
      await snapshot(copyPage, id + '-근거-안내', true);
    }
    for (const [id, situation, actionText] of [
      ['01-05', '쓸 자리 3개는 남겨야 해요.', '한 회사가 7자리를 쓰고 있으면'],
      ['08-07', '실패한 3건만 고쳐 다시 보내야 해요.', '실패한 세 건만 재전송한다'],
      ['09-04', '새 버전 오류가 2% 이상이면 확대를 멈추는 규칙이에요.', '새 모듈의 적용 범위를 더 넓히지 않는다'],
    ]) {
      const incident = catalog.find(item => item.id === id);
      await copyPage.goto(root + '#/daily/' + id);
      await title(copyPage, incident);
      assert.ok((await copyPage.locator('.daily-situation').innerText()).includes(situation));
      const bound = id === '09-04' ? copyPage.locator('#daily-result') : copyPage.locator('#daily-judgment');
      assert.ok((await bound.innerText()).includes(actionText));
      await snapshot(copyPage, id + '-최종-교정', true);
    }
    await copyPage.close();
    verified.push('11-01·09-04 근거 오답, 18-08 근거 미표시에서 조치는 맞고 근거 안내만 표시. 01-05의 한 회사당 동시 실행 7자리 한도, 08-07 재전송 3건, 09-04 시험군 2% 확대 중단 문구 확인.');
  }
  for (const [id, initial, initialResult, variants] of probes) {
    const incident = catalog.find(incident => incident.id === id);
    if (!incident) continue;
    const probe = watch(await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }));
    await probe.goto(root + '#/daily/' + id);
    await title(probe, incident);
    assert.equal(await probe.locator('#daily-experiment-value').count(), 0);
    await choices(probe).nth(incident.answer).check();
    await probe.locator('#daily-submit').click();
    const parameter = probe.locator('#daily-experiment-value');
    const outcome = probe.locator('#daily-experiment-result');
    assert.equal(await parameter.inputValue(), initial);
    assert.match(await outcome.innerText(), initialResult);
    for (const [value, expected] of variants) {
      await parameter.fill(value);
      assert.match(await outcome.innerText(), expected);
    }
    await parameter.fill('-1');
    assert.equal(await outcome.isVisible(), false);
    await probe.getByText('범위 안의 정수를 입력하세요.').waitFor();
    await parameter.fill(variants.at(-1)[0]);
    await probe.reload();
    await title(probe, incident);
    assert.equal(await parameter.inputValue(), variants.at(-1)[0]);
    await noOverflow(probe);
    await snapshot(probe, id + '-모형-mobile', true);
    await probe.close();
    verified.push(id + ' 복기 전 실험 숨김, 모형 기본값과 경계 조절, 잘못된 값 거절, 390px에서 복귀.');
  }

  const withoutProbe = catalog.find(incident => incident.id === '07-11');
  if (withoutProbe) {
    const noProbe = watch(await browser.newPage());
    await noProbe.goto(root + '#/daily/' + withoutProbe.id);
    await title(noProbe, withoutProbe);
    await choices(noProbe).nth(withoutProbe.answer).check();
    await noProbe.locator('#daily-submit').click();
    await noProbe.locator('#daily-result').waitFor();
    assert.equal(await noProbe.locator('.daily-experiment').count(), 0);
    await noProbe.close();
    verified.push('07-11에는 06-11의 시간 예산 모형을 표시하지 않음.');
  }

  const exampleNote = Object.entries(pairNotes).find(([, note]) => note.link);
  if (exampleNote) {
    const [id, note] = exampleNote;
    const one = catalog.find(item => item.id === id);
    const two = catalog[catalog.indexOf(one) + 1];
    const paired = watch(await browser.newPage({ viewport: { width: 850, height: 902 }, deviceScaleFactor: 2 }));
    async function solve(item) {
      await title(paired, item);
      assert.equal(await paired.locator('#daily-pair').count(), 0);
      await choices(paired).nth(item.answer).check();
      await paired.locator('#daily-submit').click();
      await paired.locator('#daily-pair summary').click();
      assert.ok(await paired.locator('#daily-pair').getByText(note.explanation, { exact: true }).isVisible());
      assert.ok(await prompt(paired, note).isVisible());
    }
    await paired.goto(root + '#/daily/' + one.id);
    await solve(one);
    await act(paired, 'pair-resource').click();
    await paired.waitForURL('**#/' + note.link.name + '/' + note.link.id);
    await paired.locator('[data-do="daily-return"]').click();
    await title(paired, one);
    assert.equal(await paired.locator('#daily-pair').evaluate(node => node.open), true);
    await act(paired, 'pair').click();
    await solve(two);
    await snapshot(paired, '짝-원리-설명과-관련자료', true);
    await paired.close();
    verified.push('원고의 같은 원리 설명을 홀수·짝수 사건의 복기에서 확인하고 지정된 관련 자료와 양방향 복귀를 사용.');
  }

  const offline = await browser.newContext({ offline: true });
  const file = watch(await offline.newPage());
  const network = [];
  file.on('request', request => { if (/^https?:/.test(request.url())) network.push(request.url()); });
  const fileRoot = pathToFileURL(resolve(process.env.ORBIT_HTML ?? 'dist/Orbit.html')).href;
  await file.goto(fileRoot + (practiceEdition ? '#/today' : ''));
  await title(file, first);
  await field(file, first.clue).click();
  await act(file, 'clue').click();
  await choices(file).nth(first.answer).check();
  await file.locator('#daily-submit').click();
  await file.getByText('목표에 맞는 조치예요.').waitFor();
  await file.goto(fileRoot + '#/first');
  await file.locator('#shift-time').waitFor();
  await file.goto(fileRoot + '#/case/database');
  await file.locator('#request').waitFor();
  await file.goto(fileRoot + '#/today');
  await title(file, first);
  await file.getByText('목표에 맞는 조치예요.').waitFor();
  assert.deepEqual(network, []);
  verified.push('네트워크를 끈 Chrome의 단일 HTML에서 오늘의 사건으로 진입. 기존 첫 실험과 DB 실험 주소로 이동한 뒤 돌아와 판단 복기. 외부 요청 0건.');

  if (process.env.ORBIT_DAILY_COMPLETE === '1') {
    const catalogPage = watch(await browser.newPage({ viewport: { width: 390, height: 844 } }));
    await catalogPage.goto(root + '#/today');
    await title(catalogPage, first);
    const index = new Map(catalog.map(incident => [incident.id, incident]));
    const openedLinks = new Set();
    let searches = 0;
    let directLinks = 0;
    for (const incident of catalog) {
      await catalogPage.goto(root + '#/daily/' + incident.id);
      await title(catalogPage, incident);
      await noOverflow(catalogPage);
      assert.equal(await choices(catalogPage).count(), 3);
      assert.equal(await act(catalogPage, 'web-search').count(), 0);
      const search = act(catalogPage, 'search');
      if (await search.count()) {
        searches++;
        await search.evaluate(node => node.click());
        await catalogPage.locator('#question-count').waitFor();
        assert.ok(parseInt(await catalogPage.locator('#question-count').innerText(), 10) > 0);
        await catalogPage.locator('[data-do="daily-return"]').evaluate(node => node.click());
        await title(catalogPage, incident);
      }
      if (await act(catalogPage, 'related').count()) directLinks++;
      if (process.env.ORBIT_DAILY_PAIRS_COMPLETE !== '1') continue;
      const note = pairNote(incident.id, pairNotes);
      const peer = index.get(pairId(incident.id));
      assert.ok(note && peer);
      assert.equal(await catalogPage.locator('#daily-pair').count(), 0);
      await catalogPage.evaluate(({ answer, clue, id }) => {
        if (id === '16-02') {
          document.querySelector('#daily-observation-' + clue).click();
          document.querySelector('[data-daily="clue"][data-option="' + clue + '"]').click();
        }
        document.querySelector('[name="daily-choice"][value="' + answer + '"]').click();
        document.querySelector('#daily-judgment').requestSubmit();
      }, { answer: incident.answer, clue: incident.clue, id: incident.id });
      const summary = catalogPage.locator('#daily-pair summary');
      await summary.evaluate(node => node.click());
      assert.ok(await catalogPage.locator('#daily-pair').getByText(note.explanation, { exact: true }).isVisible());
      assert.ok(await prompt(catalogPage, note).isVisible());
      if (incident.id === '16-02') {
        assert.equal(incident.observations[incident.clue].name, '자정 간격');
        assert.match(incident.observations[incident.clue].detail, /23시간/);
        assert.ok(await catalogPage.getByText('결정적인 근거를 찾았어요.').isVisible());
        assert.equal(await act(catalogPage, 'search').count(), 0);
        assert.equal(await act(catalogPage, 'related').count(), 0);
        assert.equal(await act(catalogPage, 'pair-resource').count(), 0);
        await footer(catalogPage).evaluate(node => node.click());
        const web = act(catalogPage, 'web-search');
        assert.match(await web.innerText(), /일광 절약 시간[\s\S]+인터넷 필요/);
        assert.equal(new URL(await web.getAttribute('href')).searchParams.get('q'), '"일광 절약 시간"');
        assert.equal(await web.getAttribute('target'), '_blank');
        await snapshot(catalogPage, '16-02-자정-간격', true);
        for (const width of [850, 320]) {
          await catalogPage.setViewportSize({ width, height: 902 });
          const [label, hint] = await Promise.all([web.locator(':scope > span').boundingBox(), web.locator('small').boundingBox()]);
          assert.ok(hint.x - label.x - label.width >= 8 || hint.y >= label.y + label.height);
          await noOverflow(catalogPage);
          await web.scrollIntoViewIfNeeded();
          await snapshot(catalogPage, '16-02-웹-검색-' + width);
        }
        await catalogPage.setViewportSize({ width: 390, height: 844 });
      }
      if (note.link) {
        const href = '#/' + note.link.name + '/' + note.link.id;
        assert.equal(await catalogPage.locator('main a[href="' + href + '"]').count(), 1);
        if (!openedLinks.has(href)) {
          await act(catalogPage, 'pair-resource').evaluate(node => node.click());
          await catalogPage.waitForURL('**' + href);
          await catalogPage.locator('[data-do="daily-return"]').evaluate(node => node.click());
          await title(catalogPage, incident);
          assert.equal(await catalogPage.locator('#daily-pair').evaluate(node => node.open), true);
          openedLinks.add(href);
        }
      }
      await act(catalogPage, 'pair').evaluate(node => node.click());
      await title(catalogPage, peer);
      await catalogPage.locator('[data-do="daily-return"]').evaluate(node => node.click());
      await title(catalogPage, incident);
      assert.equal(await catalogPage.locator('#daily-pair').evaluate(node => node.open), true);
    }
    verified.push('216건의 고유 링크, 제목, 조치 세 개, 390px 가로 넘침 없음.');
    verified.push('216건에서 직접 자료 링크 ' + directLinks + '개 확인. 제목 검색 링크 ' + searches + '개를 열어 모두 결과가 있는지 확인.');
    if (process.env.ORBIT_DAILY_PAIRS_COMPLETE === '1')
      verified.push('216건을 제출해 각 사건의 원리와 적용 질문, 짝 사건과 돌아가기 확인. 중복을 뺀 원리·질문 경로 '
        + openedLinks.size + '개와 16-02 자정 간격 23시간 근거 확인.');
  }
  assert.deepEqual(errors, []);
  await writeFile(join(evidence, '브라우저-QA.json'), JSON.stringify({ verified, errors }, null, 2) + '\n');
  console.log('Orbit daily Chrome checks passed. ' + evidence);
} finally {
  await browser.close();
}
