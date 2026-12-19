import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { encorePlans, followRequest, scenarios, simulateEncore } from '../src/encore-model.js';

// The reference works only with cumulative limits. It never carries unused capacity forward.
export function independentEncore(spec, plan) {
  let arrivals = 0, bookings = 0, dispatched = 0;
  return Array.from({ length: 600 }, (_, second) => {
    arrivals += second < 300 ? spec.first : spec.last;
    const bookingLimit = second < plan.start * 60 + spec.boot ? 400 : 400 + 100 * plan.servers;
    const senderLimit = Math.min(plan.senders * 100, plan.upgrade ? 1200 : 900);
    bookings = Math.min(arrivals, bookings + bookingLimit);
    dispatched = Math.min(90_000 + bookings, dispatched + senderLimit);
    return { arrivals, bookings, dispatched };
  });
}

const win = {
  'early-2': [{ start: -2, servers: 6, senders: 9, upgrade: false }, 120_000, 162],
  'late-2': [{ start: 3, servers: 6, senders: 10, upgrade: true }, 90_000, 142],
  'early-5': [{ start: -5, servers: 6, senders: 9, upgrade: false }, 120_000, 180],
  'late-5': [{ start: 0, servers: 6, senders: 10, upgrade: true }, 90_000, 160],
};

export function inspectEncore() {
  let checked = 0;
  let relations = 0;
  const conditions = [];
  for (const spec of scenarios) {
    const selector = [];
    let best = null;
    let winners = [];
    for (const plan of encorePlans()) {
      const result = simulateEncore(spec, plan);
      const reference = independentEncore(spec, plan);
      let bookingMax = 0, smsMax = 90_000;
      for (const [index, row] of result.timeline.slice(1).entries()) {
        const expected = reference[index];
        if (row.receivedTotal !== expected.arrivals || row.reservedTotal !== expected.bookings || row.sentTotal !== expected.dispatched) {
          assert.fail(JSON.stringify({ spec, plan, index, row, expected }));
        }
        if (row.receivedTotal !== row.reservedTotal + row.bookingQueue || 90_000 + row.reservedTotal !== row.sentTotal + row.smsQueue) {
          assert.fail('Conservation error for ' + spec.id + ', second ' + index + ', ' + JSON.stringify(plan));
        }
        bookingMax = Math.max(bookingMax, expected.arrivals - expected.bookings);
        smsMax = Math.max(smsMax, 90_000 + expected.bookings - expected.dispatched);
        relations += 2;
      }
      const bookQueue = reference.at(-1).arrivals - reference.at(-1).bookings;
      const smsQueue = 90_000 + reference.at(-1).bookings - reference.at(-1).dispatched;
      const cost = plan.servers * (10 - plan.start) + 10 * plan.senders;
      const meets = bookingMax === 0 && smsQueue === 0;
      assert.deepEqual([result.metrics.bookingMax, result.metrics.smsMax, result.metrics.bookingAtDeadline, result.metrics.smsAtDeadline,
        result.metrics.usage, result.metrics.met], [bookingMax, smsMax, bookQueue, smsQueue, cost, meets]);
      if (meets) {
        const score = Number(plan.upgrade) * 1000 + cost;
        if (best === null || score < best) { best = score; winners = []; }
        if (score === best) winners.push(plan);
      }
      checked++;
      selector.push({ plan, result: result.metrics, boundaries: result.boundaries });
    }
    assert.equal(selector.length, 1584);
    const [plan, smsMax, usage] = win[spec.id];
    assert.deepEqual(winners, [plan]);
    assert.deepEqual([simulateEncore(spec, plan).metrics.smsMax, simulateEncore(spec, plan).metrics.usage], [smsMax, usage]);
    conditions.push({ condition: spec, winners, inputs: selector });
  }
  assert.equal(checked, 6336);
  assert.equal(relations, 7_603_200);
  return { format: 'orbit-encore-audit/1', checked, relations, conditions };
}

function examples() {
  const spec = scenarios[1];
  const situation = [
    ...scenarios.map(spec => [spec.id + '-minimum', spec, win[spec.id][0]]),
    ['late-same-front-plan', spec, win['early-2'][0]],
    ['late-ready-one-minute-late', spec, { start: 4, servers: 6, senders: 10, upgrade: true }],
    ['late-no-new-servers', spec, { start: 0, servers: 0, senders: 9, upgrade: false }],
    ['late-more-workers-only', spec, { ...win['early-2'][0], senders: 10 }],
    ['late-upgrade-only', spec, { ...win['early-2'][0], upgrade: true }],
    ['late-gemini-proposal', spec, { start: -5, servers: 6, senders: 9, upgrade: false }],
    ['late-gemini-conditional', spec, { start: -5, servers: 6, senders: 10, upgrade: true }],
  ];
  return situation.map(([name, condition, plan]) => {
    const run = simulateEncore(condition, plan);
    const requestIds = [1, 390000, 390001, 390002, 420000];
    if (run.metrics.firstUnsent) requestIds.push(run.metrics.firstUnsent - 1, run.metrics.firstUnsent, run.metrics.firstUnsent + 1);
    if (run.metrics.firstUnprocessed) requestIds.push(run.metrics.firstUnprocessed - 1, run.metrics.firstUnprocessed, run.metrics.firstUnprocessed + 1);
    const traces = [...new Set(requestIds)].map(id => followRequest(run, id)).filter(Boolean);
    return { name, condition, plan, ...run, traces };
  });
}

if (process.argv[2]) {
  const out = process.argv[2];
  await mkdir(out, { recursive: true });
  const audit = inspectEncore();
  await writeFile(join(out, '전체-입력-검산.json'), JSON.stringify(audit) + '\n');
  await writeFile(join(out, '초별-원자료.json'), JSON.stringify({ format: 'orbit-encore-timeline/1',
    convention: 'timeline[0] is the state at noon before second 0; timeline[t+1] is the state after second t; item events are stamped with t.',
    examples: examples() }) + '\n');
  console.log(audit.checked + ' inputs, ' + audit.relations + ' conservation checks, 11 full timelines');
}
