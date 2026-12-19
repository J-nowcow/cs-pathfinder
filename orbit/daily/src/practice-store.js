import { validReadingPoint } from './reading-position.js';
import { practiceById, practiceCases, fieldValues, validPlan, probeInitial, originalConditions } from './practice-model.js';
import { archive, mergeArchive, parseArchive, hasId } from './journal.js';
import { exportDaily, dailyMergeChanges } from './daily-transfer.js';
import { encoreKey, mergeEncore, parseEncore } from './encore-store.js';

const key = 'orbit.practice.v1.case.';
const lastKey = 'orbit.practice.v1.latest';
const format = 'orbit-practice/1';
const known = (id) => typeof id === 'string' && Object.hasOwn(practiceById, id);
const object = value => value && typeof value === 'object' && !Array.isArray(value);
const small = (value, length) => typeof value === 'string' && value.length <= length;
const stamp = value => Number.isSafeInteger(value) && value > 0 && value <= 8640000000000000;
const at = () => Date.now();
const newId = () => crypto.randomUUID();
const limited = (value, size, check) => Array.isArray(value) && value.length <= size && value.every(check);
const probeOK = (incident, value) => incident.probe ? fieldValues(incident.probe).includes(value) : value === 0;

function stageOK(incident, stage) {
  if (!object(stage) || !Object.hasOwn(incident.input, stage.condition) || !Number.isInteger(stage.condition)
    || !stamp(stage.started) || !validPlan(incident, stage.plan) || !probeOK(incident, stage.probe)
    || !small(stage.note, 600) || !small(stage.prediction, 40) || typeof stage.showAI !== 'boolean') return false;
  const sources = incident.sources(incident.input[stage.condition]);
  if (stage.panel != null && (!Number.isInteger(stage.panel) || !Object.hasOwn(sources, stage.panel))) return false;
  const rows = sources.flatMap(source => source.rows.map(row => row.id));
  const picked = item => item === null || rows.includes(item);
  const list = value => limited(value, rows.length, id => rows.includes(id));
  const snapshot = run => object(run) && stamp(run.at) && validPlan(incident, run.plan) && list(run.opened)
    && picked(run.marked) && small(run.note, 600) && small(run.prediction, 40) && probeOK(incident, run.probe);
  const runOK = run => snapshot(run) && object(run.metrics) && ['base', 'mine', 'ai'].every(side =>
    limited(run.metrics[side], incident.metrics.length, Number.isFinite) && run.metrics[side].length === incident.metrics.length);
  const decisionOK = decision => snapshot(decision) && typeof decision.edited === 'boolean';
  if (stage.beforeHelp != null && !decisionOK(stage.beforeHelp)) return false;
  if (stage.hintBefore != null && !snapshot(stage.hintBefore)) return false;
  if (stage.showHint != null && typeof stage.showHint !== 'boolean') return false;
  if (stage.completion != null && (!object(stage.completion) || !runOK(stage.completion.run) || !small(stage.completion.why, 500)))
    return false;
  if (stage.afterHelp != null && !runOK(stage.afterHelp)) return false;
  if (stage.draftEdited != null && typeof stage.draftEdited !== 'boolean') return false;
  if (stage.numberDraft != null && (!object(stage.numberDraft) || Object.entries(stage.numberDraft).some(([key, value]) =>
    !incident.fields.some(field => field.key === key && !field.options && key !== 'start') || !small(value, 40)))) return false;
  if (stage.details != null && !limited(stage.details, 20, name => small(name, 80))) return false;
  const aiOK = view => object(view) && ['saved', 'device', 'saved-mac', 'pasted'].includes(view.kind) && snapshot(view.before)
    && (view.kind !== 'pasted' || Object.keys(view).every(key => key === 'kind' || key === 'before')
      && Object.keys(view.before).every(key => ['at', 'plan', 'opened', 'marked', 'prediction', 'note', 'probe'].includes(key)))
    && (view.reply === undefined || small(view.reply, 2500))
    && (view.proposal === undefined || validPlan(incident, view.proposal))
    && (view.status === undefined || ['ready', 'invalid', 'error', 'cancelled'].includes(view.status))
    && (view.replayedAt === undefined || view.kind === 'saved-mac' && stamp(view.replayedAt))
    && (view.checked === undefined || object(view.checked) && stamp(view.checked.at) && validPlan(incident, view.checked.plan)
      && probeOK(incident, view.checked.probe) && ['mine', 'model'].every(side =>
        limited(view.checked[side], incident.metrics.length, Number.isFinite) && view.checked[side].length === incident.metrics.length));
  return list(stage.opened) && picked(stage.marked) && limited(stage.runs, 100, runOK)
    && limited(stage.ai, 40, aiOK) && (stage.first === null || runOK(stage.first))
    && (stage.firstAI === null || aiOK(stage.firstAI)) && typeof stage.exposed === 'boolean';
}

function valid(record) {
  if (!object(record) || !known(record.caseId) || !hasId(record.id) || !stamp(record.created)
    || !stamp(record.updated) || !small(record.reflection, 600) || typeof record.boundary !== 'boolean'
    || !Number.isFinite(record.position) || record.position < 0 || record.position > 100000) return false;
  const incident = practiceById[record.caseId];
  if (record.focusId != null && !small(record.focusId, 80)) return false;
  if (record.previewCondition != null && (!Number.isInteger(record.previewCondition) || !Object.hasOwn(incident.input, record.previewCondition)))
    return false;
  if (!limited(record.stages, 2, stage => stageOK(incident, stage)) || record.stages.length < 1) return false;
  if (record.prior) {
    const { plan, at, source, condition } = record.prior;
    const mode = record.prior.mode;
    const current = record.stages[0].condition;
    return record.stages.length === 1 && (mode === 'repeat' ? current === condition
      : mode === 'known' ? current !== condition
        : (mode === 'new' || mode === undefined) && current >= originalConditions)
      && stamp(at) && hasId(source) && Number.isInteger(condition) && Object.hasOwn(incident.input, condition) && validPlan(incident, plan);
  }
  return record.stages.every(stage => stage.condition < originalConditions)
    && (record.stages.length === 1 || record.stages[0].condition !== record.stages[1].condition);
}

export function snapshot(stage) {
  const { plan, opened, marked, prediction, note, probe } = stage;
  return { at: at(), plan: { ...plan }, opened: [...opened], marked, prediction, note, probe };
}

export function makeStage(incident, condition) {
  return { condition, started: at(), plan: { ...incident.draft }, probe: probeInitial(incident),
    opened: [], panel: null, marked: null, note: '', prediction: '', runs: [], first: null, ai: [], firstAI: null, showAI: false, exposed: false };
}

const canonical = value => Array.isArray(value) ? value.map(canonical) : object(value)
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
const content = record => {
  const { updated, position, focusId, readingPoint, ...rest } = record;
  const stages = rest.stages.map(({ details, numberDraft, ...stage }) => ({
    ...stage, ...(Object.keys(numberDraft ?? {}).length ? { numberDraft } : {}),
  }));
  return JSON.stringify(canonical({ ...rest, stages }));
};
const investigated = record => Boolean(record.prior || record.stages.some(stage => stage.runs.length || stage.opened.length
  || stage.draftEdited || stage.note || stage.prediction || Object.keys(stage.numberDraft ?? {}).length));
const pick = (value, fields) => Object.fromEntries(Object.entries(value).filter(([key]) => fields.includes(key)));
const snapshots = ['at', 'plan', 'opened', 'marked', 'prediction', 'note', 'probe'];
function cleanRun(run) {
  return { ...pick(run, [...snapshots, 'hadHint', 'hadAI']), metrics: pick(run.metrics, ['base', 'mine', 'ai']) };
}
function cleanView(view) {
  return { ...pick(view, ['kind', 'status', 'reply', 'proposal', 'replayedAt']), before: pick(view.before, snapshots),
    ...(view.checked ? { checked: pick(view.checked, ['at', 'plan', 'probe', 'mine', 'model']) } : {}) };
}
function cleanSession(record) {
  const fields = ['id', 'caseId', 'created', 'updated', 'reflection', 'boundary', 'position', 'focusId', 'previewCondition'];
  return { ...pick(record, fields), ...(validReadingPoint(record.readingPoint) ? { readingPoint: pick(record.readingPoint, ['id', 'top', 'width', 'height']) } : {}), ...(record.prior ? { prior: pick(record.prior, ['plan', 'at', 'source', 'condition', 'mode']) } : {}),
    stages: record.stages.map(stage => ({
      ...pick(stage, ['condition', 'started', 'plan', 'probe', 'opened', 'panel', 'marked', 'note', 'prediction', 'details',
        'showAI', 'showHint', 'exposed', 'draftEdited', 'numberDraft']),
      runs: stage.runs.map(cleanRun), first: stage.first && cleanRun(stage.first),
      ai: stage.ai.map(cleanView), firstAI: stage.firstAI && cleanView(stage.firstAI),
      ...(stage.beforeHelp ? { beforeHelp: pick(stage.beforeHelp, [...snapshots, 'edited']) } : {}),
      ...(stage.hintBefore ? { hintBefore: pick(stage.hintBefore, snapshots) } : {}),
      ...(stage.afterHelp ? { afterHelp: cleanRun(stage.afterHelp) } : {}),
      ...(stage.completion ? { completion: { run: cleanRun(stage.completion.run), why: stage.completion.why } } : {}),
    })),
  };
}
const draw = count => crypto.getRandomValues(new Uint32Array(1))[0] % count;
function makeSession(incident, condition = draw(originalConditions), prior) {
  return { id: newId(), caseId: incident.id, created: at(), updated: at(), stages: [makeStage(incident, condition)],
    reflection: '', boundary: false, position: 0, ...(prior ? { prior } : {}) };
}

const readSession = (raw, id) => {
  const value = JSON.parse(raw);
  if (value === null) return { active: null, sessions: [] };
  if (!object(value) || !limited(value.sessions, 150, row => valid(row) && row.caseId === id)
    || !value.sessions.some(row => row.id === value.active)) throw new Error('실전 기록을 읽을 수 없어요.');
  return { active: value.active, sessions: value.sessions.map(cleanSession) };
};

export function practiceStore(storage = localStorage) {
  const memory = new Map();
  const revisions = new WeakMap();
  let warning = '';
  function read(id) {
    try {
      if (!memory.get(id)?.unsaved) memory.set(id, readSession(storage.getItem(key + id), id));
    } catch {
      warning = '브라우저에 저장된 실전 기록을 읽을 수 없어요.';
    }
    return memory.get(id) ?? { active: null, sessions: [] };
  }
  function persist(id, bucket, latest = true) {
    memory.set(id, bucket);
    try {
      const { active, sessions } = bucket;
      storage.setItem(key + id, JSON.stringify({ active, sessions }));
      if (latest) storage.setItem(lastKey, id);
      delete bucket.unsaved;
      warning = '';
    } catch {
      bucket.unsaved = true;
      warning = '브라우저 저장에 실패했어요. 기록을 파일로 내려받을 수 있어요.';
    }
  }
  function save(record) {
    // Read again so that separate tabs can start distinct attempts without dropping either.
    const bucket = read(record.caseId);
    let index = bucket.sessions.findIndex(row => row.id === record.id);
    const previous = bucket.sessions[index];
    const baseline = revisions.get(record);
    const changed = content(record);
    if (previous && baseline != null && baseline !== content(previous) && changed !== content(previous)) {
      if (baseline === changed) return false;
      record.id = newId();
      index = -1;
    }
    if (index === -1 && bucket.sessions.length >= 150) {
      warning = '이 사건의 기록이 150회에 도달했어요. 현재 입력은 이 탭에서 유지돼요.';
      return false;
    }
    record.updated = previous && changed === content(previous) ? previous.updated : at();
    const saved = structuredClone(record);
    if (index >= 0) bucket.sessions[index] = saved;
    else bucket.sessions.push(saved);
    bucket.active = record.id;
    revisions.set(record, content(saved));
    persist(record.caseId, bucket, investigated(record) && (!previous || changed !== content(previous)));
    return index === -1 && Boolean(previous);
  }
  function active(id, attempt) {
    const bucket = read(id);
    const saved = bucket.sessions.find(row => row.id === (attempt ?? bucket.active));
    if (!saved) return undefined;
    const record = structuredClone(saved);
    revisions.set(record, content(saved));
    return record;
  }
  function activate(id, attempt) {
    const bucket = read(id);
    if (bucket.active === attempt && latest() === id || !bucket.sessions.some(row => row.id === attempt)) return;
    bucket.active = attempt;
    persist(id, bucket, false);
  }
  function start(incident, condition) {
    const record = makeSession(incident, condition);
    save(record);
    return record;
  }
  function startFresh(incident, previous, mode = 'new') {
    const stage = previous.stages.at(-1);
    const run = stage.runs.at(-1);
    const seen = seenConditions(previous.caseId);
    const unseen = incident.input.map((_, i) => i).filter(i => i >= originalConditions && !seen.has(i));
    const known = [...seen].filter(i => i !== stage.condition);
    const pool = mode === 'repeat' ? [stage.condition] : mode === 'known' ? known : unseen;
    if (!pool.length || !run) return previous;
    const prior = { plan: { ...run.plan }, at: run.at, source: previous.id, condition: stage.condition, mode };
    const record = makeSession(incident, pool[draw(pool.length)], prior);
    save(record);
    return record;
  }
  function list() {
    return practiceCases.flatMap(incident => read(incident.id).sessions);
  }
  function seenConditions(id) {
    return new Set(read(id).sessions.flatMap(record => [
      ...record.stages.map(stage => stage.condition),
      ...(record.previewCondition != null ? [record.previewCondition]
        : record.boundary && record.stages.length === 1 && !record.prior
          ? [(record.stages[0].condition + 1) % originalConditions] : []),
    ]));
  }
  function latest() {
    try {
      const last = storage.getItem(lastKey);
      const rows = list().filter(investigated).sort((a, b) => b.updated - a.updated
        || Number(b.caseId === last) - Number(a.caseId === last));
      return rows[0]?.caseId ?? null;
    } catch { return null; }
  }
  function exportText() {
    const encore = parseEncore(storage.getItem(encoreKey));
    return JSON.stringify({ format, latest: latest(), sessions: list(), legacy: JSON.parse(archive(storage)), daily: exportDaily(storage),
      ...(encore.records.length ? { encore } : {}) }, null, 2);
  }
  function importText(raw) {
    if (raw.length > 15_000_000) throw new Error('15MB 이내의 Orbit 기록 파일을 골라 주세요.');
    let incoming;
    try { incoming = JSON.parse(raw); } catch { throw new Error('JSON 파일을 읽을 수 없어요.'); }
    if (incoming?.format !== format) return { legacy: mergeArchive(raw, storage), practice: 0 };
    if (!limited(incoming.sessions, 1500, valid) || (incoming.latest !== null && !known(incoming.latest))
      || new Set(incoming.sessions.map(row => row.id)).size !== incoming.sessions.length)
      throw new Error('실전 항목을 확인해 주세요. 가져오기를 취소했어요.');
    const identities = new Map(list().map(row => [row.id, row.caseId]));
    if (incoming.sessions.some(row => identities.has(row.id) && identities.get(row.id) !== row.caseId))
      throw new Error('다른 사건에 같은 실전 ID가 있어요. 가져오기를 취소했어요.');
    incoming.sessions = incoming.sessions.map(cleanSession);
    const dailyChanges = dailyMergeChanges(incoming.daily, storage);
    const legacyRaw = JSON.stringify(incoming.legacy);
    parseArchive(legacyRaw);
    const backups = new Map();
    const encoreRaw = storage.getItem(encoreKey);
    const encore = incoming.encore === undefined ? null : mergeEncore(JSON.stringify(incoming.encore), encoreRaw);
    const before = storage.getItem(lastKey);
    let practice = 0;
    try {
      for (const incident of practiceCases) {
        const group = incoming.sessions.filter(row => row.caseId === incident.id);
        if (!group.length) continue;
        const stored = storage.getItem(key + incident.id);
        const bucket = readSession(stored, incident.id);
        if (memory.get(incident.id)?.unsaved) throw new Error('이 탭에 저장되지 않은 조사 기록이 있어요. 먼저 기록을 내려받으세요.');
        backups.set(key + incident.id, stored);
        for (const row of group) {
          const index = bucket.sessions.findIndex(current => current.id === row.id);
          if (index === -1) {
            bucket.sessions.push(row);
            practice++;
          } else if (content(row) !== content(bucket.sessions[index])) {
            throw new Error('같은 실전 ID에 다른 판단이 들어 있어요. 가져오기를 취소했어요.');
          }
        }
        if (bucket.sessions.length > 150) throw new Error('한 사건의 실전 기록은 최대 150회까지 가져올 수 있어요.');
        bucket.active ??= group.reduce((a, b) => a.updated > b.updated ? a : b).id;
        storage.setItem(key + incident.id, JSON.stringify(bucket));
      }
      if (incoming.latest && !before) storage.setItem(lastKey, incoming.latest);
      if (encore?.added) {
        backups.set(encoreKey, encoreRaw);
        storage.setItem(encoreKey, encore.text);
      }
      for (const { name, raw, next } of dailyChanges) {
        backups.set(name, raw);
        storage.setItem(name, JSON.stringify(next));
      }
      const legacy = mergeArchive(legacyRaw, storage);
      for (const keyName of backups.keys()) if (keyName.startsWith(key)) memory.delete(keyName.slice(key.length));
      return { legacy, practice, ...(dailyChanges.length ? { daily: dailyChanges.length } : {}), ...(encore ? { encore: encore.added } : {}) };
    } catch (error) {
      for (const [name, value] of backups) {
        if (value === null) storage.removeItem(name);
        else storage.setItem(name, value);
      }
      if (before === null) storage.removeItem(lastKey);
      else storage.setItem(lastKey, before);
      throw error;
    }
  }
  return { active, activate, start, startFresh, save, list, seenConditions, latest, exportText, importText, warning: () => warning };
}
