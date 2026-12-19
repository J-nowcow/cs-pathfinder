import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deadline, encoreTarget, followRequest, scenarios, secondsLabel, simulateEncore } from '../src/encore-model.js';
import { encoreKey, encoreStore, mergeEncore, parseEncore, recordSnapshot } from '../src/encore-store.js';
import { inspectEncore } from '../tools/encore-audit.mjs';

const late = scenarios[1];
const shared = { start: -2, servers: 6, senders: 9, upgrade: false };
test('every plan has matching independent cumulative results and both conservation equations hold each second', () => {
  const audit = inspectEncore();
  assert.equal(audit.checked, 6336);
  assert.equal(audit.relations, 7_603_200);
  assert.deepEqual(scenarios.map(encoreTarget), [{ upgrade: false, usage: 162 }, { upgrade: true, usage: 142 },
    { upgrade: false, usage: 180 }, { upgrade: true, usage: 160 }]);
});
test('FIFO follows the first unsent request and adjacent IDs using event second, not end-of-second timestamp', () => {
  const run = simulateEncore(late, shared);
  assert.equal(run.metrics.firstUnsent, 390001);
  assert.equal(run.metrics.smsAtDeadline, 30_000);
  assert.deepEqual(followRequest(run, 390000), { id: 390000, arrival: 569, reserved: 569, sent: 599, status: 'sent' });
  assert.deepEqual(followRequest(run, 390001), { id: 390001, arrival: 570, reserved: 570, sent: null, status: 'sms' });
  assert.deepEqual(followRequest(run, 390002), { id: 390002, arrival: 570, reserved: 570, sent: null, status: 'sms' });
  const fixed = simulateEncore(late, { ...shared, senders: 10, upgrade: true });
  assert.deepEqual(followRequest(fixed, 390001), { id: 390001, arrival: 570, reserved: 570, sent: 570, status: 'sent' });
  assert.equal(followRequest(fixed, 420000).sent, 599);
  assert.equal(followRequest(run, 0), null);
  assert.equal(followRequest(run, 420001), null);
});
test('mail may be empty before all bookings are processed, and late capacity expires every second', () => {
  const delayed = simulateEncore(late, { start: 4, servers: 6, senders: 10, upgrade: true });
  assert.equal(delayed.metrics.bookingAtDeadline, 36_000);
  assert.equal(delayed.metrics.smsAtDeadline, 0);
  assert.equal(followRequest(delayed, 384001).status, 'booking');
  assert.equal(simulateEncore(late, { ...shared, servers: 0 }).metrics.bookingAtDeadline, 180_000);
  assert.equal(simulateEncore(late, { ...shared, senders: 10 }).metrics.smsAtDeadline, 30_000);
  assert.equal(simulateEncore(late, { ...shared, upgrade: true }).metrics.smsAtDeadline, 30_000);
  const early = simulateEncore(scenarios[0], shared);
  assert.equal(early.timeline[300].smsQueue, 120_000);
  assert.equal(early.boundaries.smsEmpty, 540);
  assert.equal(early.timeline.length, deadline + 1);
  assert.equal(early.timeline[0].smsQueue, 90_000);
  assert.equal(early.timeline[1].bookingCapacity, 1000);
  assert.equal(early.timeline[600].smsQueue, 0);
  assert.deepEqual([-300, 0, 300, 599, 600].map(secondsLabel),
    ['11:55:00', '12:00:00', '12:05:00', '12:09:59', '12:10:00']);
});
test('archive validation retains incomplete plans, evidence and exposure and detects collision before merge', () => {
  const backing = new Map();
  const storage = { getItem: key => backing.get(key) ?? null, setItem: (key, value) => backing.set(key, value) };
  const store = encoreStore(storage);
  const record = store.start();
  record.source = 'flow';
  record.opened = ['flow'];
  record.marked = ['flow'];
  record.time = -300;
  record.prediction = '30000';
  record.beforeAI = recordSnapshot(record);
  store.save(record);
  const saved = storage.getItem(encoreKey);
  assert.deepEqual(encoreStore(storage).open(), record);
  assert.equal(mergeEncore(saved, saved).added, 0);
  assert.equal(mergeEncore(saved, null).added, 1);
  const conflict = parseEncore(saved);
  conflict.records[0].prediction = '0';
  assert.throws(() => mergeEncore(JSON.stringify(conflict), saved), /같은 예매 회차 ID/);
  assert.equal(storage.getItem(encoreKey), saved);
});
