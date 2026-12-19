import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gradeRun, nextPractice } from '../src/practice-next.js';
import { practiceCases, plans, winningPlans, calculateRun } from '../src/practice-model.js';
import { practiceStore, snapshot } from '../src/practice-store.js';

const makeMemory = () => {
  const data = new Map();
  return {
    get length() { return data.size; },
    key: i => [...data.keys()][i],
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: key => data.delete(key),
  };
};

function makeRun(incident, stage, plan, evidence, flags = {}) {
  const input = incident.input[stage.condition];
  const marked = evidence ? incident.sources(input).flatMap(source => source.rows).find(row => row.decisive).id : null;
  const result = calculateRun(incident, stage.condition, plan, stage.probe);
  return { ...snapshot(stage), plan, marked, opened: marked ? [marked] : [], ...flags,
    metrics: Object.fromEntries(Object.entries(result).map(([side, value]) => [side, value.metrics])) };
}

test('all 42 conditions distinguish missing evidence, wrong action, first-use help, and independently confirmed results', () => {
  let count = 0;
  for (const incident of practiceCases) {
    for (const [condition] of incident.input.entries()) {
      count++;
      const store = practiceStore(makeMemory());
      const record = store.start(incident, 0);
      const stage = record.stages[0];
      stage.condition = condition;
      const winning = winningPlans(incident, condition).plans[0];
      const losing = plans(incident).find(plan => !gradeRun(incident, stage, { plan, opened: [], marked: null }).action);
      const recommend = () => nextPractice({ incident, record, stage, seen: new Set([condition]), related: true });
      stage.runs = [makeRun(incident, stage, winning, false)];
      assert.equal(recommend().action, 'evidence', incident.id);
      stage.runs = [makeRun(incident, stage, losing, true)];
      assert.equal(recommend().action, 'adjust', incident.id);
      stage.first = makeRun(incident, stage, winning, true, { hadAI: true });
      stage.runs = [stage.first];
      assert.match(recommend().why, /AI 제안을 열기 전 실행은 기록에 없어요/);
      stage.beforeHelp = { ...makeRun(incident, stage, losing, true), edited: true };
      assert.match(recommend().why, /AI 제안을 열기 전 입력과 이후 첫 실행의 조치가 달라요/);
      delete stage.beforeHelp;
      stage.first = makeRun(incident, stage, losing, true, { hadAI: false });
      stage.runs = [stage.first, makeRun(incident, stage, winning, true, { hadAI: false })];
      assert.match(recommend().why, /첫 실행( 뒤 조치를 고쳤어요|은 시한을)/);
      stage.first = stage.runs.at(-1);
      assert.match(recommend().why, /확인했어요/);
      stage.runs = [makeRun(incident, stage, winning, true, { hadAI: false, hadHint: true })];
      assert.match(recommend().why, /이 회차에서 힌트를 열었어요/);
      assert.equal(gradeRun(incident, stage, stage.runs.at(-1)).action, true);
    }
  }
  assert.equal(count, 42);
});

test('older records preserve unknown exposure and failed first choice remains after a same-condition repeat', () => {
  const incident = practiceCases[0];
  const storage = makeMemory();
  const original = practiceStore(storage);
  const previous = original.start(incident, 0);
  const stage = previous.stages[0];
  const plan = winningPlans(incident, 0).plans[0];
  stage.first = makeRun(incident, stage, plan, true);
  stage.runs = [stage.first];
  original.save(previous);
  const imported = practiceStore(makeMemory());
  assert.deepEqual(imported.importText(original.exportText()), { legacy: 0, practice: 1 });
  const restored = imported.active(incident.id);
  assert.equal(Object.hasOwn(restored.stages[0].first, 'hadAI'), false);
  const repeat = imported.startFresh(incident, restored, 'repeat');
  assert.equal(repeat.stages[0].condition, stage.condition);
  assert.equal(repeat.prior.mode, 'repeat');
  assert.equal(repeat.prior.source, restored.id);
  assert.equal(repeat.stages[0].first, null);
  assert.deepEqual(imported.active(incident.id, restored.id).stages[0].first, stage.first);
});

test('archive duplication is idempotent and same-ID conflicts never partially import', () => {
  const incident = practiceCases[0];
  const store = practiceStore(makeMemory());
  const record = store.start(incident, 0);
  const same = JSON.parse(store.exportText());
  same.sessions[0].position = 5;
  assert.deepEqual(store.importText(JSON.stringify(same)), { legacy: 0, practice: 0 });
  const fresh = practiceStore(makeMemory());
  fresh.start(practiceCases[1], 1);
  same.sessions.push(...JSON.parse(fresh.exportText()).sessions);
  same.sessions[0].stages[0].note = '별도 판단';
  same.sessions[0].updated = record.updated + 100;
  const before = store.exportText();
  assert.throws(() => store.importText(JSON.stringify(same)), /같은 실전 ID/);
  assert.equal(store.exportText(), before);
  same.sessions[0].caseId = practiceCases[1].id;
  same.sessions[0].stages = same.sessions[1].stages;
  assert.throws(() => store.importText(JSON.stringify(same)), /다른 사건에 같은 실전 ID/);
});

test('two edits based on the same saved revision preserve both draft branches', () => {
  const incident = practiceCases[0];
  const storage = makeMemory();
  const firstTab = practiceStore(storage);
  const secondTab = practiceStore(storage);
  const first = firstTab.start(incident, 1);
  const second = secondTab.active(incident.id);
  first.stages[0].note = '첫 탭';
  firstTab.save(first);
  second.stages[0].note = '둘째 탭';
  assert.equal(secondTab.save(second), true);
  assert.notEqual(first.id, second.id);
  assert.deepEqual(firstTab.list().map(row => row.stages[0].note), ['첫 탭', '둘째 탭']);
});
