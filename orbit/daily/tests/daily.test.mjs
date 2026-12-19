import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { joinedPage, queueLoad, retryBudget, rolloutErrors } from '../src/daily-experiments.js';
import { loadPairs } from '../tools/daily-pairs.mjs';
import { loadManuscripts } from '../tools/daily-manuscripts.mjs';
import { dailyLayout, grade, pairId, pairNote, restoreDailyDraft, localDay, previousDay, recommend, paymentTiming, simulatePayment, validDailyAttempt } from '../src/daily-model.js';

const base = new URL('../', import.meta.url);
const complete = process.env.ORBIT_DAILY_COMPLETE === '1';
const input = process.env.ORBIT_DAILY_MANUSCRIPTS ?? fileURLToPath(new URL('manuscripts', base));
const catalog = await loadManuscripts(input, { complete });
const pairsComplete = process.env.ORBIT_DAILY_PAIRS_COMPLETE === '1';
const notes = await loadPairs(process.env.ORBIT_DAILY_CONNECTIONS ?? fileURLToPath(new URL('원리연결.md', base)),
  catalog, { complete: pairsComplete });
const index = new Map(catalog.map(incident => [incident.id, incident]));
const scenarios = [];
const bundle = await build({
  absWorkingDir: fileURLToPath(base), stdin: {
    contents: "export {dailyConnection} from './src/daily-connections.js'; export {exactQuestions} from './src/pathfinder.js'; export {archive, append, mergeArchive} from './src/journal.js';",
    resolveDir: fileURLToPath(base),
  }, bundle: true, format: 'esm', platform: 'node', write: false,
});
const { dailyConnection, exactQuestions, archive, append, mergeArchive } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const questions = JSON.parse(await readFile(new URL('examples/pathfinder-index.json', base)));
const linkedIds = new Set(questions.map(question => question.id));
const principles = new Set(['queue', 'isolation', 'coalesce', 'locks']);

function attempt(incident, day, action = true, evidence = true) {
  return { kind: 'daily-attempt', at: Date.parse(day), data: {
    layout: dailyLayout, caseId: incident.id, day, choice: action ? incident.answer : (incident.answer + 1) % 3,
    clue: evidence ? incident.clue : null, opened: [0, 1, 2],
  } };
}

function store() {
  const entries = new Map();
  return {
    get length() { return entries.size; },
    key: i => [...entries.keys()][i],
    getItem: id => entries.get(id) ?? null,
    setItem: (id, value) => entries.set(id, value),
    removeItem: id => entries.delete(id),
  };
}

test('local date keys follow the selected timezone through midnight and DST', () => {
  const previous = process.env.TZ;
  try {
    for (const [zone, expected] of [
      ['Asia/Seoul', '2026-12-19'], ['Pacific/Kiritimati', '2026-12-19'], ['America/Los_Angeles', '2026-12-18'],
    ]) {
      process.env.TZ = zone;
      assert.equal(localDay(new Date('2026-12-18T15:00:00Z')), expected, zone);
    }
    assert.equal(previousDay('2028-03-01'), '2028-02-29');
    assert.equal(previousDay('2027-01-01'), '2026-12-31');
    assert.equal(previousDay('2027-03-14'), '2027-03-13');
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
});

test('attempt format rejects impossible marks; timer model changes only the connection wait', () => {
  assert.equal(validDailyAttempt({ caseId: '01-01', day: '2027-02-29', clue: 1, choice: 0, opened: [1] }), false);
  assert.equal(validDailyAttempt({ caseId: '01-01', day: '2028-02-29', clue: 1, choice: 0, opened: [0] }), false);
  assert.equal(validDailyAttempt({ caseId: '01-01', day: '2028-02-29', clue: 1, choice: 0, opened: [0, 1, 1] }), false);
  assert.deepEqual(simulatePayment(true), { wait: 1180, queryEnd: 1188, completedAt: 1190, finalSettlementAt: 1180 });
  assert.deepEqual(simulatePayment(false), { wait: 0, queryEnd: 8, completedAt: 10, finalSettlementAt: 1180 });
  assert.deepEqual(simulatePayment(true, 0), simulatePayment(false, 0));
  assert.deepEqual(simulatePayment(false, 0), { wait: 10, queryEnd: 18, completedAt: 20, finalSettlementAt: 10 });
  assert.deepEqual(simulatePayment(true, 5), { wait: 15, queryEnd: 23, completedAt: 25, finalSettlementAt: 15 });
  assert.deepEqual(simulatePayment(false, 5), { wait: 0, queryEnd: 8, completedAt: 10, finalSettlementAt: 18 });
  assert.equal(simulatePayment(false, 8).finalSettlementAt, 18);
  assert.equal(simulatePayment(false, 2000).finalSettlementAt, 2010);
  assert.deepEqual(simulatePayment(true, 2000), { wait: 2010, queryEnd: 2018, completedAt: 2020, finalSettlementAt: 2010 });
  for (const value of [-1, 0.5, 2001, NaN]) assert.throws(() => simulatePayment(false, value), RangeError);
});

test('four single-parameter experiments match their manuscript and boundary values', () => {
  assert.deepEqual(joinedPage(1), { totals: [9, 8, 6], products: [1, 0, 0], displayedCards: 1, missingProducts: 22 });
  assert.equal(joinedPage(9).displayedCards, 1);
  assert.equal(joinedPage(10).displayedCards, 2);
  assert.equal(joinedPage(17).displayedCards, 2);
  assert.equal(joinedPage(18).displayedCards, 3);
  assert.deepEqual(joinedPage(20).products, [9, 8, 3]);
  assert.equal(joinedPage(23).missingProducts, 0);

  assert.deepEqual(queueLoad(1), { remaining: 210000, clearsIn: null });
  assert.deepEqual(queueLoad(5), { remaining: 90000, clearsIn: null });
  assert.deepEqual(queueLoad(7), { remaining: 30000, clearsIn: 450 });
  assert.deepEqual(queueLoad(8), { remaining: 0, clearsIn: 300 });
  assert.deepEqual(queueLoad(10), { remaining: 0, clearsIn: 180 });

  for (const [budget, attempts] of [[0, 0], [119, 0], [120, 1], [250, 1], [299, 1], [300, 2], [479, 2], [480, 3], [600, 3]])
    assert.equal(retryBudget(budget).attempts, attempts);

  assert.deepEqual(rolloutErrors(0), { all: 4, allRate: 0.04, cohortRate: 0, allStops: false, cohortStops: false });
  assert.equal(rolloutErrors(1).cohortStops, false);
  assert.equal(rolloutErrors(2).cohortStops, true);
  assert.deepEqual(rolloutErrors(10), { all: 14, allRate: 0.14, cohortRate: 10, allStops: false, cohortStops: true });
  assert.deepEqual(rolloutErrors(100), { all: 104, allRate: 1.04, cohortRate: 100, allStops: false, cohortStops: true });
});

test('record restoration merges old and daily attempt events, ignores duplicate imports, rolls back failed writes', () => {
  const item = { caseId: '01-01', day: '2026-12-19', clue: 1, choice: 0, opened: [1] };
  const source = store();
  append('topic', { id: 'queue', origin: null, parent: null, attempt: null }, source);
  const old = archive(source);
  append('daily-attempt', item, source);
  append('daily-attempt', { ...item, choice: 2 }, source);
  const target = store();
  assert.equal(mergeArchive(old, target), 1);
  const workingSet = target.setItem;
  let writes = 0;
  target.setItem = (...args) => { if (++writes > 1) throw new Error('quota'); workingSet(...args); };
  assert.throws(() => mergeArchive(archive(source), target), /저장 공간/);
  assert.equal(archive(target), old);
  target.setItem = workingSet;
  assert.equal(mergeArchive(archive(source), target), 2);
  assert.equal(mergeArchive(archive(source), target), 0);
  assert.deepEqual(JSON.parse(archive(target)).records.slice(1).map(row => row.data.choice), [0, 2]);
});

test('all delivered rows keep distinct keys, title-data pairs, balanced placements, and relevant routes', { skip: !catalog.length }, async () => {
  assert.equal(new Set(catalog.map(incident => incident.id)).size, catalog.length);
  const first = index.get('01-01');
  if (first) {
    const observed = [...first.observations[0].detail.matchAll(/([0-9,]+)ms/g)].map(match => Number(match[1].replaceAll(',', '')));
    assert.deepEqual(observed, [paymentTiming.wait, paymentTiming.query, paymentTiming.transform]);
    assert.equal(first.clue, 1);
  }
  if (complete) assert.equal(catalog.length, 216);
  const groups = new Map();
  const sourceFiles = new Map();
  for (const incident of catalog) {
    assert.equal(incident.observations.length, 3);
    assert.ok(incident.observations[incident.clue]?.detail);
    assert.deepEqual(grade(incident, attempt(incident, '2026-12-19', true, false).data), { action: true, evidence: false });
    assert.deepEqual(grade(incident, attempt(incident, '2026-12-19', false, true).data), { action: false, evidence: true });
    const area = incident.id.slice(0, 2);
    if (!sourceFiles.has(area)) sourceFiles.set(area, (await readFile(join(input, area + '.md'), 'utf8')).split(/\r?\n/));
    const source = sourceFiles.get(area).find(line => line.split('|')[1]?.trim() === incident.id).split('|').slice(1, -1).map(value => value.trim());
    for (const [position, observation] of incident.observations.entries()) {
      const original = source[3 + incident.observationOrder[position]];
      const space = original.indexOf('=');
      assert.deepEqual(observation, { name: original.slice(0, space).trim(), detail: original.slice(space + 1).trim() });
    }
    assert.equal(incident.observationOrder[incident.clue], Number(source[6]) - 1);
    assert.equal(incident.choices[incident.answer].label, source[7]);
    assert.equal(incident.choices[incident.answer].feedback, source[8]);
    if (!groups.has(incident.group)) groups.set(incident.group, { options: [0, 0, 0], observations: [0, 0, 0] });
    const counts = groups.get(incident.group);
    counts.options[incident.answer]++;
    counts.observations[incident.clue]++;
    const link = dailyConnection(incident);
    const matches = exactQuestions(incident.keyword);
    if (!link) assert.equal(matches.length, 0, incident.id);
    else if (link.name === 'questions') {
      assert.equal(link.query, incident.keyword);
      assert.equal(link.matches, matches.length);
      assert.ok(link.matches > 1, incident.id);
    } else assert.ok(link.name === 'indexed' ? linkedIds.has(link.id) : principles.has(link.id), incident.id);
  }
  for (const [group, { options, observations }] of groups) if (complete || options.reduce((a, b) => a + b) === 12) {
    assert.deepEqual(options, [4, 4, 4], group);
    assert.deepEqual(observations, [4, 4, 4], group);
  }
});

test('06-11 opens the time-budget question and 16-02 uses its pair without an empty title search', { skip: !complete }, () => {
  assert.equal(dailyConnection(index.get('06-11')).id, '01adb8f9-173d-458d-b58c-40a69553aa92');
  assert.equal(dailyConnection(index.get('16-02')), null);
  if (pairsComplete) assert.equal(pairNote('16-02', notes).link, null);
});

test('older preview records retain the original marked observation and action when display placement changes', { skip: !index.has('01-02') }, () => {
  const item = index.get('01-02');
  const previous = { caseId: item.id, day: '2026-12-19', clue: 2, choice: 0, opened: [2, 0] };
  assert.deepEqual(grade(item, previous), { action: true, evidence: true });
  const draft = restoreDailyDraft(item, { ...previous, expanded: [2], retry: null, position: 87 });
  assert.equal(draft.layout, dailyLayout);
  assert.equal(draft.clue, item.clue);
  assert.equal(draft.choice, item.answer);
  assert.deepEqual(draft.expanded, [item.clue]);
  assert.equal(draft.position, 87);
});

test('layout 2 preserves every marked, opened and expanded observation under the new order', { skip: !catalog.length }, () => {
  for (const item of catalog) {
    for (const oldPosition of [0, 1, 2]) {
      const target = item.observationOrder.indexOf(item.previousObservationOrder[oldPosition]);
      const attempt = { layout: 2, caseId: item.id, day: '2026-12-19', choice: item.answer, opened: [oldPosition], clue: oldPosition };
      assert.ok(validDailyAttempt(attempt));
      assert.deepEqual(grade(item, attempt), { action: true, evidence: target === item.clue });
      const draft = restoreDailyDraft(item, { ...attempt, expanded: [oldPosition], retry: null, position: 87 });
      assert.deepEqual(draft, { ...attempt, layout: dailyLayout, opened: [target], expanded: [target], clue: target, retry: null, position: 87 });
      assert.equal(restoreDailyDraft(item, draft), draft);
    }
  }
});

const triples = items => items.filter((_, i) => i % 3 === 0).map((item, i) => ({
  first: item.id, positions: items.slice(i * 3, i * 3 + 3).map(row => row.clue + 1),
})).map(block => ({ ...block, permutation: new Set(block.positions).size === 3 }));

test('every complete area has at least one evidence position repeated within a triple', { skip: !complete }, () => {
  const blocks = triples(catalog);
  for (let start = 0; start < blocks.length; start += 4)
    assert.ok(blocks.slice(start, start + 4).some(block => !block.permutation), blocks[start].first);
  assert.deepEqual(blocks.slice(0, 3).map(block => block.positions), [[2, 2, 1], [1, 3, 2], [3, 3, 3]]);
});

test('pinned recommendation, paired practice, low exposure, exhaustion and clock rewind follow recorded history', { skip: !index.has('02-01') }, () => {
  const start = '2026-12-19';
  const next = '2026-12-20';
  const recent = attempt(index.get('01-01'), start, true, false);
  const pins = { [start]: { id: '01-01', reason: 'start' } };
  assert.deepEqual(recommend({ cases: catalog, events: [], pins: {}, day: start }), pins[start]);
  const pair = recommend({ cases: catalog, events: [recent], pins, day: next });
  assert.deepEqual(pair, { id: '01-02', reason: 'practice', source: '01-01', focus: 'evidence' });
  const corrected = { ...attempt(index.get('01-01'), start), at: recent.at + 1000 };
  const afterCorrection = recommend({ cases: catalog, events: [recent, corrected], pins, day: next });
  assert.notEqual(afterCorrection.reason, 'practice');
  assert.notEqual(afterCorrection.id, '01-01');
  const future = attempt(index.get('01-01'), '2026-12-22', false, false);
  assert.deepEqual(recommend({ cases: catalog, events: [future], pins: {}, day: start }), pins[start]);
  const exhausted = catalog.filter(incident => incident.group === index.get('01-01').group)
    .map(incident => attempt(incident, start, false, true));
  assert.equal(recommend({ cases: catalog, events: exhausted, pins, day: next }).id, '02-01');
  assert.deepEqual(recommend({ cases: catalog, events: exhausted, pins: { ...pins, [next]: pair }, day: next }), pair);
  assert.deepEqual(recommend({ cases: catalog, events: exhausted, pins: { ...pins, [next]: pair }, day: start }), pins[start]);
  const manual = attempt(index.get('01-02'), start, false);
  assert.equal(recommend({ cases: catalog, events: [manual], pins, day: next }).id, '01-01');
  const correctYesterday = attempt(index.get('01-01'), next);
  assert.notEqual(recommend({ cases: catalog, events: [recent, correctYesterday], pins, day: '2026-12-21' }).reason, 'practice');
});

test('shared pair notes are identical from both cases and reference existing offline material', { skip: !Object.keys(notes).length }, () => {
  if (pairsComplete) assert.equal(Object.keys(notes).length, 108);
  for (const [first, note] of Object.entries(notes)) {
    const second = pairId(first);
    assert.ok(index.has(first) && index.has(second));
    assert.deepEqual(pairNote(second, notes), note);
    assert.equal(pairId(second), first);
    assert.match(note.prompt, /\S/);
    if (note.link) assert.ok(note.link.name === 'indexed' ? linkedIds.has(note.link.id) : ['queue', 'isolation', 'deadline', 'coalesce', 'locks'].includes(note.link.id));
  }
});

test('365 local dates across several histories retain pin identity and actionable recommendation reasons', { skip: !catalog.length }, () => {
  for (const profile of ['no-play', 'consistent', 'mixed', 'missed']) {
    const events = [];
    const pins = {};
    const history = [];
    for (let i = 0; i < 365; i++) {
      const day = localDay(new Date(2026, 11, 19 + i, 13));
      const pin = recommend({ cases: catalog, events, pins, day });
      assert.ok(index.has(pin.id));
      const incident = index.get(pin.id);
      const played = new Set(events.map(event => event.data.caseId));
      if (played.size < catalog.length) assert.ok(!played.has(pin.id));
      let practiceEvidence;
      if (pin.reason === 'practice') {
        assert.notEqual(profile, 'consistent');
        const sourceCase = index.get(pin.source);
        const source = events.findLast(event => event.data.caseId === pin.source && event.data.day === previousDay(day)
          && (pin.focus === 'action' ? !grade(sourceCase, event.data).action : !grade(sourceCase, event.data).evidence));
        assert.ok(source);
        assert.equal(pairId(pin.source), pin.id);
        assert.equal(sourceCase.group, incident.group);
        assert.notEqual(pins[previousDay(day)]?.reason, 'practice');
        practiceEvidence = {
          attempt: source.data,
          expectedChoice: sourceCase.answer,
          expectedClue: sourceCase.clue,
          sharedPrinciple: pairNote(pin.source, notes)?.title ?? null,
        };
      }
      if (pin.reason === 'revisit') assert.equal(played.size, catalog.length);
      if (pin.reason === 'new') {
        assert.ok(!played.has(pin.id));
        assert.ok(!Object.values(pins).some(value => value.id === pin.id));
      }
      if (pin.reason === 'variety') {
        const seen = new Set([...played, ...Object.values(pins).map(value => value.id)]);
        const count = group => [...seen].filter(id => index.get(id).group === group).length;
        const unseen = catalog.filter(candidate => !seen.has(candidate.id));
        assert.ok(unseen.some(candidate => count(candidate.group) > count(incident.group)));
        assert.ok(unseen.every(candidate => count(candidate.group) >= count(incident.group)));
      }
      pins[day] = pin;
      if (profile !== 'no-play' && (profile !== 'mixed' || i % 5 !== 2)) {
        const data = attempt(incident, day, profile === 'consistent' || profile === 'mixed' && i % 4 !== 0,
          profile === 'consistent' || profile === 'mixed' && i % 6 !== 1);
        if (profile === 'consistent') assert.deepEqual(grade(incident, data.data), { action: true, evidence: true });
        events.push(data);
      }
      assert.deepEqual(recommend({ cases: catalog, events, pins, day }), pin);
      history.push({ date: day, recommendation: pin, practiceEvidence,
        attempt: events.at(-1)?.data.day === day ? events.at(-1).data : null });
    }
    scenarios.push({ profile, history });
  }
});

test('write machine-readable audit for independent review', { skip: !process.env.ORBIT_DAILY_AUDIT }, async () => {
  const fields = catalog.map(incident => ({
    id: incident.id, group: incident.group, title: incident.title, answerPosition: incident.answer + 1,
    recommendedAction: incident.choices[incident.answer].label,
    evidencePosition: incident.clue + 1, cue: incident.observations[incident.clue].name,
    observationSourcePositions: incident.observationOrder.map(i => i + 1),
    layout2ObservationSourcePositions: incident.previousObservationOrder.map(i => i + 1),
    choiceLengths: incident.choices.map(choice => [...choice.label].length),
    feedbackLengths: incident.choices.map(choice => [...choice.feedback].length),
    keyword: incident.keyword, connected: dailyConnection(incident),
    pairedWith: pairId(incident.id), pairPrinciple: pairNote(incident.id, notes)?.title ?? null,
  }));
  const counts = {};
  for (const entry of fields) {
    const group = counts[entry.group] ??= { cases: 0, positions: [0, 0, 0], evidence: [0, 0, 0] };
    group.cases++;
    group.positions[entry.answerPosition - 1]++;
    group.evidence[entry.evidencePosition - 1]++;
  }
  const extreme = (property, select) => fields.reduce((summary, entry) => {
    const lengths = entry[property];
    const chosen = select(...lengths);
    const key = lengths.filter(length => length === chosen).length > 1 ? 'tie'
      : lengths[entry.answerPosition - 1] === chosen ? 'answer' : 'alternate';
    summary[key]++;
    return summary;
  }, { answer: 0, alternate: 0, tie: 0 });
  const lengthDistribution = {
    choiceLongest: extreme('choiceLengths', Math.max),
    choiceShortest: extreme('choiceLengths', Math.min),
    feedbackLongest: extreme('feedbackLengths', Math.max),
  };
  const pairAudit = Object.entries(notes).map(([first, note]) => {
    const second = pairId(first);
    const content = note.explanation + '\n' + note.prompt;
    const matches = [first, second].filter(id => content.includes(index.get(id).choices[index.get(id).answer].label));
    return { first, second, title: note.title, link: note.link, exactAnswerQuotes: matches };
  });
  await writeFile(process.env.ORBIT_DAILY_AUDIT, JSON.stringify({ complete, pairsComplete, pairCount: Object.keys(notes).length, count: catalog.length,
    groups: counts, evidenceTriples: triples(catalog), lengthDistribution, positionBase: { caseAudit: 1, attempt: 0 },
    cases: fields, pairs: pairAudit, scenarios }, null, 2) + '\n');
});
