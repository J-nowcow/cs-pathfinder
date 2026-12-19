import { test } from 'node:test';
import assert from 'node:assert/strict';
import { externalQuestion, parseExternalReply } from '../src/practice-external-model.js';
import { plans, practiceById, practiceCases } from '../src/practice-model.js';

test('336 public prompts disclose only the explicitly picked evidence and hash public text', () => {
  let count = 0;
  for (const incident of practiceCases) {
    const zero = externalQuestion(incident, 0, []);
    for (const index of incident.input.keys()) {
      assert.equal(externalQuestion(incident, index, []).prompt, zero.prompt);
      const sources = incident.sources(incident.input[index]);
      for (let mask = 0; mask < 2 ** sources.length; mask++) {
        count++;
        const selected = [...sources.keys()].filter(i => mask & (1 << i));
        const q = externalQuestion(incident, index, selected);
        assert.deepEqual(q.selected, selected.map(i => sources[i].label));
        const line = q.prompt.split('\n').find(line => line.startsWith('이 질문에 넣은 자료'));
        assert.equal(line, '이 질문에 넣은 자료 · ' + (selected.length ? selected.map(i => {
          const source = sources[i];
          return source.label + ' [' + source.rows.map(row => row.label + ' = ' + row.value).join(' / ') + ']';
        }).join(' / ') : '없음'));
        assert.ok(!/2026-|\/Users\/|"condition"|"seed"|"decisive"/.test(q.prompt));
        assert.equal(Object.keys(parseExternalReply(incident, q,
          JSON.stringify({ 표식: q.tag, 조치: plans(incident)[0] }))).includes('plan'), true);
      }
    }
  }
  assert.equal(count, 336);
});

test('different disclosed deadlines change the public marker, hidden deadlines do not', () => {
  const incident = practiceById['06-11'];
  const before = externalQuestion(incident, 2, []);
  const after = externalQuestion(incident, 1, []);
  assert.equal(before.tag, after.tag);
  assert.doesNotMatch(before.prompt, /299|300/);
  const former = externalQuestion(incident, 2, [0]);
  const latter = externalQuestion(incident, 1, [0]);
  assert.notEqual(former.tag, latter.tag);
  assert.match(former.prompt, /299ms/);
  assert.match(latter.prompt, /300ms/);
  assert.deepEqual(parseExternalReply(incident, latter, JSON.stringify({ 표식: former.tag, 조치: { attempts: 2 } })), { error: 'stale' });
});

test('reply validates JSON shape, duplicate keys, allowed actions, expected units and a request for missing evidence', () => {
  const incident = practiceById['06-11'];
  const q = externalQuestion(incident, 2, []);
  const check = value => parseExternalReply(incident, q, JSON.stringify({ 표식: q.tag, ...value }));
  assert.deepEqual(check({ 조치: { attempts: 1 } }), { plan: { attempts: 1 }, prediction: undefined });
  assert.deepEqual(check({ 조치: { attempts: 2 }, 예상: { 항목: '최악 응답 시간 (ms)', 값: 300 } }), { plan: { attempts: 2 }, prediction: 300 });
  assert.equal(check({ 조치: { attempts: 4 } }).error, 'plan');
  assert.equal(check({ 조치: { attempts: '2' } }).error, 'plan');
  assert.equal(check({ 조치: { attempts: 2 }, 예상: { 항목: '최악 응답 시간 (초)', 값: 0.3 } }).error, 'expected');
  assert.equal(check({ 조치: { attempts: 2 }, 예상: { 항목: '최악 응답 시간 (ms)', 값: '300ms' } }).error, 'expected');
  assert.equal(check({ 조치: { attempts: 2 }, 예상: { 항목: '최악 응답 시간 (ms)', 값: -1 } }).error, 'expected');
  assert.equal(check({ 조치: { attempts: 2 }, 외부URL: 'https://invalid.test/' }).error, 'format');
  assert.equal(check({ 자료요청: '임의의 사용자 기록' }).error, 'source');
  assert.equal(check({ 자료요청: '호출 헤더' }).request, '호출 헤더');
  assert.equal(check({ 자료요청: '호출 헤더', 조치: { attempts: 1 } }).error, 'source');
  const now = externalQuestion(incident, 2, [0]);
  assert.equal(parseExternalReply(incident, now, JSON.stringify({ 표식: now.tag, 자료요청: '호출 헤더' })).error, 'source');
  assert.equal(parseExternalReply(incident, q, '{"표식":"' + q.tag + '","조치":{"attempts":1,"attempts":2}}').error, 'format');
  assert.equal(parseExternalReply(incident, q, '설명 뒤 JSON ' + JSON.stringify({ 표식: q.tag, 조치: { attempts: 2 } })).error, 'format');
  assert.equal(parseExternalReply(incident, q, '```json\n' + JSON.stringify({ 표식: q.tag, 조치: { attempts: 2 } }) + '\n```').plan.attempts, 2);
});

test('boundary proposals replay against actual practice rules', () => {
  const retry = practiceById['06-11'];
  assert.deepEqual(retry.simulate(retry.input[2], { attempts: 2 }).metrics, [300, 1, 2]);
  assert.deepEqual(retry.simulate(retry.input[1], { attempts: 2 }).metrics, [300, 0, 2]);
  const news = practiceById['05-01'];
  assert.deepEqual(news.simulate(news.input[3], { workers: 8, contract: 0 }).metrics, [799, 300, 8]);
  assert.deepEqual(news.simulate(news.input[2], { workers: 8, contract: 0 }).metrics, [800, 0, 8]);
});
