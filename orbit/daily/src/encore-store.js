import { validReadingPoint } from './reading-position.js';
import { scenarioById, scenarios, planOK, requests, deadline, defaultPlan } from './encore-model.js';

export const encoreKey = 'orbit.encore.v1';
const evidence = ['flow', 'boot', 'sender'];
const object = value => value && typeof value === 'object' && !Array.isArray(value);
const idOK = value => typeof value === 'string' && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/.test(value);
const small = (value, max) => typeof value === 'string' && value.length <= max;
const number = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
const stamp = value => number(value, 1, 8640000000000000);
const cursor = value => number(value, -300, deadline);
const sources = value => Array.isArray(value) && value.length <= evidence.length
  && new Set(value).size === value.length && value.every(id => evidence.includes(id));
const snapshotOK = attempt => object(attempt) && stamp(attempt.at) && planOK(attempt.plan) && cursor(attempt.time)
  && sources(attempt.opened) && sources(attempt.marked) && attempt.marked.every(id => attempt.opened.includes(id)) && small(attempt.prediction, 100);

function recordOK(record) {
  return object(record) && idOK(record.id) && Object.hasOwn(scenarioById, record.scenario) && stamp(record.started)
    && (record.prior == null || idOK(record.prior)) && ['first', 'next', 'repeat', 'review'].includes(record.mode)
    && planOK(record.plan) && cursor(record.time) && small(record.prediction, 100) && small(record.note, 600)
    && sources(record.opened) && sources(record.marked) && record.marked.every(id => record.opened.includes(id))
    && (record.source == null || record.opened.includes(record.source))
    && Array.isArray(record.runs) && record.runs.length <= 60 && record.runs.every(snapshotOK)
    && (record.first == null || snapshotOK(record.first))
    && (record.beforeAI == null || snapshotOK(record.beforeAI)) && (record.afterAI == null || snapshotOK(record.afterAI))
    && typeof record.aiOpen === 'boolean' && [null, 'proposal', 'conditional'].includes(record.aiReplay)
    && (record.overlay == null || typeof record.overlay === 'boolean')
    && (record.trace == null || number(record.trace, 1, requests)) && number(record.position, 0, 100000)
    && (record.editedAt == null || stamp(record.editedAt)) && (record.focus == null || small(record.focus, 80))
    && (record.details == null || Array.isArray(record.details) && record.details.length <= 4
      && record.details.every(id => ['en-ai-raw', 'en-notes', 'en-predict', 'en-rules'].includes(id)));
}

export function parseEncore(raw) {
  const value = JSON.parse(raw);
  if (value === null) return { active: null, records: [] };
  if (!object(value) || !Array.isArray(value.records) || value.records.length > 150 || !value.records.every(recordOK)
    || new Set(value.records.map(record => record.id)).size !== value.records.length
    || (value.records.length ? !value.records.some(row => row.id === value.active) : value.active !== null)) {
    throw new Error('예매와 문자 기록 형식을 확인해 주세요.');
  }
  const fields = ['id', 'scenario', 'mode', 'prior', 'started', 'editedAt', 'plan', 'time', 'opened', 'marked', 'prediction',
    'note', 'source', 'aiOpen', 'aiReplay', 'overlay', 'trace', 'position', 'focus', 'details'];
  const take = (object, names) => Object.fromEntries(Object.entries(object).filter(([key]) => names.includes(key)));
  const snapshot = row => row && take(row, ['at', 'plan', 'time', 'opened', 'marked', 'prediction']);
  return { active: value.active, records: value.records.map(record => ({ ...take(record, fields),
    ...(validReadingPoint(record.readingPoint) ? { readingPoint: take(record.readingPoint, ['id', 'top', 'width', 'height']) } : {}),
    first: snapshot(record.first), beforeAI: snapshot(record.beforeAI), afterAI: snapshot(record.afterAI),
    runs: record.runs.map(snapshot),
  })) };
}

const canonical = value => Array.isArray(value) ? value.map(canonical) : object(value)
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
const content = ({ position, focus, details, editedAt, readingPoint, ...record }) => JSON.stringify(canonical(record));

export function mergeEncore(raw, currentRaw) {
  const incoming = parseEncore(raw);
  const current = parseEncore(currentRaw);
  const indexed = new Map(current.records.map(record => [record.id, record]));
  let added = 0;
  for (const record of incoming.records) {
    const previous = indexed.get(record.id);
    if (previous && content(previous) !== content(record)) throw new Error('같은 예매 회차 ID에 다른 기록이 있어요. 가져오기를 취소했어요.');
    if (!previous) {
      indexed.set(record.id, record);
      added++;
    }
  }
  if (indexed.size > 150) throw new Error('예매와 문자 기록은 최대 150회까지 가져올 수 있어요.');
  return { added, text: JSON.stringify({ active: current.active ?? incoming.active, records: [...indexed.values()] }) };
}

export function recordSnapshot(record) {
  const { plan, time, opened, marked, prediction } = record;
  return { at: Date.now(), plan: { ...plan }, time, opened: [...opened], marked: [...marked], prediction };
}

export function encoreStore(storage = localStorage) {
  let memory = { active: null, records: [] };
  let unsaved = false;
  const revisions = new WeakMap();
  function read() {
    try { if (!unsaved) memory = parseEncore(storage.getItem(encoreKey)); }
    catch { /* Keep the last usable snapshot so an open tab remains usable. */ }
    return memory;
  }
  function save(record) {
    const bucket = read();
    let index = bucket.records.findIndex(row => row.id === record.id);
    const previous = bucket.records[index];
    const baseline = revisions.get(record);
    const changed = content(record);
    if (previous && baseline !== undefined && content(previous) !== baseline && content(previous) !== changed) {
      if (changed === baseline) return 'stale';
      record.id = crypto.randomUUID();
      index = -1;
    }
    if (index < 0 && bucket.records.length >= 150) return 'limit';
    const substantive = record.runs.length || record.opened.length || record.note || record.prediction || record.mode !== 'first'
      || Object.keys(defaultPlan).some(key => record.plan[key] !== defaultPlan[key]);
    if (substantive && (!previous || changed !== content(previous))) record.editedAt = Date.now();
    const copy = structuredClone(record);
    if (index < 0) bucket.records.push(copy);
    else bucket.records[index] = copy;
    bucket.active = record.id;
    revisions.set(record, changed);
    try { storage.setItem(encoreKey, JSON.stringify(bucket)); unsaved = false; }
    catch { unsaved = true; return 'unsaved'; }
    return index === -1 && previous ? 'forked' : '';
  }
  function open(id = read().active) {
    const saved = read().records.find(row => row.id === id);
    if (!saved) return undefined;
    const copy = structuredClone(saved);
    revisions.set(copy, content(saved));
    return copy;
  }
  function start(scenario = scenarios[0].id, mode = 'first', previous) {
    const record = {
      id: crypto.randomUUID(), scenario, mode, prior: previous?.id ?? null, started: Date.now(),
      plan: { ...defaultPlan }, time: 0, opened: [], marked: [], prediction: '', note: '', source: null,
      first: null, runs: [], beforeAI: null, afterAI: null, aiOpen: false, aiReplay: null, trace: null, position: 0,
    };
    save(record);
    return record;
  }
  return { save, open, start, list: () => read().records };
}
