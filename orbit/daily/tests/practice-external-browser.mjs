import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { practiceById, practiceCases, probeInitial } from '../src/practice-model.js';
import { externalQuestion } from '../src/practice-external-model.js';

const url = process.env.ORBIT_PRACTICE_URL ?? 'http://127.0.0.1:58746/Orbit-Practice.html';
const file = pathToFileURL(process.env.ORBIT_PRACTICE_HTML ?? new URL('../dist/Orbit-Practice.html', import.meta.url).pathname).href;
const evidence = process.env.ORBIT_EVIDENCE ?? await mkdtemp(join(tmpdir(), 'orbit-round4-evidence-'));
await mkdir(evidence, { recursive: true });
const clipboardAllowed = process.env.ORBIT_NO_CLIPBOARD !== '1';
const label = process.env.ORBIT_EXTERNAL_LABEL ?? '4차';
const qaPath = process.env.ORBIT_EXTERNAL_QA;
const recordedPath = process.env.ORBIT_EXTERNAL_GEMINI;
const qa = qaPath ? JSON.parse(await readFile(qaPath, 'utf8')) : null;
const gemini = recordedPath ? JSON.parse(await readFile(recordedPath, 'utf8')).rows : [];
const profile = await mkdtemp(join(tmpdir(), 'orbit-round4-chrome-'));
const context = await chromium.launchPersistentContext(profile, {
  headless: true, channel: 'chrome', timezoneId: 'Asia/Seoul', viewport: { width: 390, height: 844 }, hasTouch: true,
});
const page = context.pages()[0];
if (clipboardAllowed) await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(url).origin });
const errors = [];
const watch = p => p.on('pageerror', error => errors.push(error.message));
watch(page);
context.on('page', watch);
const proof = { exactPrompts: 0, capturedReplies: [], syntheticBoundaries: [] };
const recordFor = (id, index) => {
  const incident = practiceById[id];
  const now = Date.now();
  const stage = { condition: index, started: now, plan: { ...incident.draft }, probe: probeInitial(incident),
    opened: [], panel: null, marked: null, note: '', prediction: '', runs: [], first: null, ai: [], firstAI: null,
    showAI: false, exposed: false };
  return { id: randomUUID(), caseId: id, created: now, updated: now, stages: [stage],
    reflection: '', boundary: false, position: 0,
    ...(index < 2 ? {} : { prior: { plan: incident.draft, at: now, source: randomUUID(), condition: 0, mode: 'new' } }) };
};
async function enter(p, id, index) {
  const synthetic = recordFor(id, index);
  await p.goto(url + '?view=cases');
  await p.evaluate(session => {
    localStorage.setItem('orbit.practice.v1.case.' + session.caseId,
      JSON.stringify({ active: session.id, sessions: [session] }));
  }, synthetic);
  await p.goto(url + '?case=' + id);
  await p.locator('#px-title').waitFor();
  return synthetic;
}
const open = p => p.locator('[data-px="external-ai"]').press('Enter');
const act = (p, name) => p.locator('[data-ext="' + name + '"]');
const prompt = p => p.locator('#px-ext-question').inputValue();
const status = p => p.locator('#px-ext-status').innerText();
const response = (tag, plan, expected) => JSON.stringify({ 표식: tag, 조치: plan, ...(expected ? { 예상: expected } : {}) });
const marker = text => text.match(/이 질문의 표식 · ([^\n]+)/)[1];
const submit = async (p, raw) => { await p.locator('#px-ext-reply').fill(raw); await act(p, 'validate').click(); };
const active = (p, id) => p.evaluate(caseId => {
  const { active, sessions } = JSON.parse(localStorage.getItem('orbit.practice.v1.case.' + caseId));
  return sessions.find(session => session.id === active).stages.at(-1);
}, id);
const mark = '모의 메모 검증 ZP4-3K7Q';
async function snap(p, name) {
  await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await p.screenshot({ path: join(evidence, name.replace(/^4차/, label) + '.png'), animations: 'disabled' });
}

try {
  for (const incident of practiceCases) {
    for (const condition of incident.input.keys()) {
      await enter(page, incident.id, condition);
      await open(page);
      const count = await page.locator('[data-ext-source]').count();
      for (let mask = 0; mask < 2 ** count; mask++) {
        const list = Array.from({ length: count }, (_, i) => i).filter(i => mask & (1 << i));
        await page.evaluate(indexes => {
          const inputs = [...document.querySelectorAll('[data-ext-source]')];
          for (const [i, input] of inputs.entries()) input.checked = indexes.includes(i);
          inputs.at(-1).dispatchEvent(new Event('change', { bubbles: true }));
        }, list);
        const expected = externalQuestion(incident, condition, list).prompt;
        assert.equal(await prompt(page), expected);
        if (qa) {
          const matching = qa.rows.find(row => row.case === incident.id && row.condition === condition && row.prompt === expected);
          assert.ok(matching);
        }
        proof.exactPrompts++;
      }
    }
  }
  assert.equal(proof.exactPrompts, 336);

  for (const sample of gemini.filter(row => row.condition !== null)) {
    const p = sample.case === '06-11' ? page : await context.newPage();
    const ask = gemini.find(row => row.case === sample.case && row.condition === null);
    await p.setViewportSize(sample.condition % 2 === 0 ? { width: 390, height: 844 } : { width: 850, height: 902 });
    await enter(p, sample.case, sample.condition);
    if (sample.case === '06-11') await p.locator('#plan-attempts').fill('2');
    else await p.locator('#plan-workers').fill('8');
    await p.getByRole('button', { name: '실행하고 비교', exact: true }).click();
    const before = await active(p, sample.case);
    await open(p);
    assert.equal(await prompt(p), ask.prompt);
    assert.equal(await p.locator('[data-ext-source]:checked').count(), 0);
    if (sample.trial === 'a2') await snap(p, '4차-850-자료-없는-복사-질문');
    await submit(p, ask.response);
    assert.match(await status(p), /추가 자료 요청/);
    assert.equal(await act(p, 'run').count(), 0);
    assert.deepEqual((await active(p, sample.case)).ai, []);
    if (sample.trial === 'a2') await snap(p, '4차-850-상위-요청-로그-요청');
    await act(p, 'requested-source').press('Enter');
    assert.equal(await p.locator('[data-ext-source]:checked').count(), 1);
    assert.equal(await prompt(p), sample.prompt);
    if (clipboardAllowed) {
      const clipboard = await p.evaluate(async () => { try { return await navigator.clipboard.readText(); } catch { return ''; } });
      if (clipboard) assert.equal(typeof clipboard, 'string');
      await act(p, 'copy').click();
      await p.waitForFunction(() => /질문을 복사했어요/.test(document.getElementById('px-ext-status').textContent));
      assert.equal(await p.evaluate(() => navigator.clipboard.readText()), sample.prompt);
    }
    await submit(p, sample.response);
    assert.match(await status(p), /조치를 확인/);
    assert.equal(await p.locator('#px-ext-result').count(), 0);
    assert.deepEqual((await active(p, sample.case)).ai, []);
    await act(p, 'run').press('Enter');
    assert.deepEqual((await p.locator('#px-ext-result tbody tr:not(:first-child) td:last-child').allTextContents()).map(Number), sample.verify.actual);
    assert.match(await p.locator('.px-ext-lanes').innerText(), new RegExp(sample.answer.예상.값));
    const after = await active(p, sample.case);
    assert.deepEqual(after.plan, before.plan);
    assert.deepEqual(after.runs, before.runs);
    assert.deepEqual(after.opened, before.opened);
    assert.equal(after.marked, before.marked);
    assert.equal(after.firstAI.kind, 'pasted');
    assert.deepEqual(Object.keys(after.ai[0]).sort(), ['before', 'kind']);
    proof.capturedReplies.push({ case: sample.case, request: ask.trial, reply: sample.trial,
      source: sample.selected, condition: sample.boundary, own: before.runs.at(-1).metrics.mine, checked: sample.verify.actual });
    await p.locator('#px-ext-result').evaluate(node => node.scrollIntoView({ block: 'start' }));
    await snap(p, '4차-' + (await p.evaluate(() => innerWidth)) + '-Gemini-' + sample.trial + '-검산');
    if (sample.case === '06-11' && sample.condition === 1) {
      const old = gemini.find(row => row.trial === 'a1');
      await submit(p, old.response);
      assert.match(await status(p), /표식과 달라요/);
      assert.equal(await p.locator('#px-ext-result').count(), 0);
    }
    if (p !== page) await p.close();
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await enter(page, '06-11', 2);
  await page.locator('.px-note summary').click();
  await page.locator('#px-note').fill(mark);
  await page.locator('[data-px="source"][data-i="0"]').click();
  await page.locator('[data-row="budget"]').click();
  await page.locator('#plan-attempts').fill('2');
  await page.getByRole('button', { name: '실행하고 비교', exact: true }).click();
  await open(page);
  assert.doesNotMatch(await prompt(page), /299ms|ZP4-3K7Q/);
  assert.equal(await page.locator('[data-ext-source]:checked').count(), 0);
  const bareTag = marker(await prompt(page));
  for (const [name, raw, expected] of [
    ['empty', '', /붙여 넣으세요/],
    ['invalid JSON', '설명과 JSON {', /앞뒤 설명/],
    ['number as string', response(bareTag, { attempts: '2' }), /숫자·문자/],
    ['out of range', response(bareTag, { attempts: 4 }), /허용 범위/],
    ['unit mismatch', response(bareTag, { attempts: 2 }, { 항목: '최악 응답 시간 (초)', 값: 0.3 }), /단위/],
    ['stale marker', response('06-11/PAST', { attempts: 2 }), /표식과 달라요/],
    ['HTML text', '<script>window.fixtureLeak=true</script> Round4PasteSentinel', /JSON 객체/],
  ]) {
    await submit(page, raw);
    assert.match(await status(page), expected);
    assert.equal(await act(page, 'run').count(), 0);
    proof.syntheticBoundaries.push({ name, accepted: false, message: await status(page) });
  }
  assert.equal(await page.evaluate(() => window.fixtureLeak), undefined);
  await submit(page, response(bareTag, { attempts: 2 }));
  await page.locator('[data-ext-source="0"]').check();
  const pickedTag = marker(await prompt(page));
  assert.notEqual(pickedTag, bareTag);
  await submit(page, response(pickedTag, { attempts: 1 }));
  await act(page, 'run').click();
  const syntheticRow = await page.locator('#px-ext-result tbody tr:nth-child(3) td').allTextContents();
  assert.deepEqual(syntheticRow, ['1', '1', '0']);
  proof.syntheticBoundaries.push({ case: '06-11', localDeadline: 299, name: 'same-condition replay',
    accepted: true, labels: ['mine', 'bare', 'shared'], overBudgetMs: syntheticRow.map(Number) });
  assert.ok(proof.syntheticBoundaries.length >= 8);
  await page.locator('#px-ext-result').evaluate(node => node.scrollIntoView({ block: 'start' }));
  await snap(page, '4차-390-자료-없이와-추가-비교');
  const sideBySide = await page.locator('#px-ext-result').innerText();
  assert.match(sideBySide, /서로 다른 조치/);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth));
  await page.locator('#px-ext-reply').fill('미완성 답');
  assert.equal(await page.locator('#px-ext-result').count(), 0);
  assert.equal(await act(page, 'run').isEnabled(), false);
  await page.locator('[data-ext-source="1"]').check();
  assert.match(await page.locator('.px-ext-lanes').innerText(), /앞서 고른 자료/);
  await submit(page, response(pickedTag, { attempts: 1 }));
  assert.match(await status(page), /표식과 달라요/);
  await page.reload();
  await open(page);
  assert.equal(await page.locator('[data-ext-source]:checked').count(), 0);
  assert.equal(await page.locator('#px-ext-reply').inputValue(), '');
  assert.equal(await page.locator('.px-ext-lanes').count(), 0);
  assert.equal((await active(page, '06-11')).firstAI.kind, 'pasted');
  assert.equal((await active(page, '06-11')).first.hadAI, false);
  await page.getByRole('button', { name: '실행하고 비교', exact: true }).click();
  assert.equal((await active(page, '06-11')).afterHelp.hadAI, true);
  const completedSession = await active(page, '06-11');
  await page.getByRole('button', { name: '같은 조건 다시 풀기', exact: true }).click();
  await open(page);
  assert.equal(await page.locator('[data-ext-source]:checked').count(), 0);
  assert.equal(await page.locator('.px-ext-lanes, #px-ext-result').count(), 0);
  assert.equal((await active(page, '06-11')).firstAI, null);
  assert.equal(completedSession.firstAI.kind, 'pasted');
  await page.goto(url + '?view=records');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '기록 내보내기' }).click()]);
  const exported = await readFile(await download.path(), 'utf8');
  assert.doesNotMatch(exported, /Round4PasteSentinel|PAST|E70CC82E43DF322F|이 질문의 표식|자료요청|최악 응답 시간/);
  assert.match(exported, /ZP4-3K7Q/);
  assert.match(exported, /"kind"\s*:\s*"pasted"/);
  await page.locator('#import').setInputFiles({ name: 'Orbit.json', mimeType: 'application/json', buffer: Buffer.from(exported) });
  await page.getByRole('status').filter({ hasText: /이미 가진 기록/ }).waitFor();

  const local = await context.newPage();
  const fetches = [];
  local.on('request', request => { if (/^https?:/.test(request.url())) fetches.push(request.url()); });
  await context.setOffline(true);
  if (clipboardAllowed) await local.addInitScript(() => {
    const replacement = Object.create(navigator.clipboard ?? {});
    replacement.writeText = async () => { throw new DOMException('clipboard denied', 'NotAllowedError'); };
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: replacement });
  });
  await local.setViewportSize({ width: 850, height: 902 });
  await local.goto(file + '?case=06-11');
  await open(local);
  if (clipboardAllowed) {
    await act(local, 'copy').click();
    assert.match(await status(local), /질문을 선택했어요/);
    assert.deepEqual(await local.locator('#px-ext-question').evaluate(node => [node.selectionStart, node.selectionEnd, node.value.length]),
      [0, (await prompt(local)).length, (await prompt(local)).length]);
  }
  await submit(local, response(marker(await prompt(local)), { attempts: 1 }));
  await act(local, 'run').click();
  assert.deepEqual(await local.locator('#px-ext-result tbody tr:nth-child(2) td').allTextContents(), ['120']);
  assert.deepEqual(fetches, []);
  await snap(local, '4차-850-오프라인-직접-복사');
  proof.offline = { httpRequests: fetches.length, fallbackSelectedWholeQuestion: clipboardAllowed ? true : null };
  assert.deepEqual(errors, []);
  await writeFile(join(evidence, label + '-AI-관측.json'), JSON.stringify(proof, null, 2) + '\n');
  console.log('336개 Chrome 복사문 · 제공된 Gemini 원문 6건 · 경계 검산 · 도움 시점 · JSON · 오프라인' + (clipboardAllowed ? ' 복사' : ' 실행'));
} finally {
  await context.close();
}
