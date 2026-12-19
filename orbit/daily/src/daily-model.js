export const dailyCases = typeof __ORBIT_DAILY_CASES__ === 'undefined' ? [] : __ORBIT_DAILY_CASES__;
export const dailyById = Object.fromEntries(dailyCases.map(incident => [incident.id, incident]));
export const isDailyId = id => typeof id === 'string' && /^(?:0[1-9]|1[0-8])-(?:0[1-9]|1[0-2])$/.test(id);
export const hasDaily = id => Object.hasOwn(dailyById, id);
export const dailyPairNotes = typeof __ORBIT_DAILY_PAIRS__ === 'undefined' ? {} : __ORBIT_DAILY_PAIRS__;
export function pairId(id) {
  const [area, number] = id.split('-');
  return area + '-' + String(Number(number) + (Number(number) % 2 ? 1 : -1)).padStart(2, '0');
}
export function pairNote(id, notes = dailyPairNotes) {
  return notes[Number(id.slice(-2)) % 2 ? id : pairId(id)] ?? null;
}
const option = number => Number.isInteger(number) && number >= 0 && number <= 2;
export const isOpened = opened => Array.isArray(opened) && opened.length <= 3
  && opened.every(option) && new Set(opened).size === opened.length;

export function localDay(date = new Date()) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, '0')).join('-');
}
export function previousDay(day) {
  const date = new Date(day + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}
export const isDay = day => typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day)
  && Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day;

export const dailyLayout = 3;
export const isDailyLayout = version => [undefined, 2, dailyLayout].includes(version);

export function validDailyAttempt(value) {
  return value !== null && typeof value === 'object'
    && isDailyLayout(value.layout) && Object.keys(value).length === (value.layout === undefined ? 5 : 6)
    && isDailyId(value.caseId) && isDay(value.day) && option(value.choice) && isOpened(value.opened)
    && (value.clue === null || option(value.clue) && value.opened.includes(value.clue));
}
const legacyChoiceOrders = [
  ['recommended', 'alternate1', 'alternate2'], ['recommended', 'alternate2', 'alternate1'],
  ['alternate1', 'recommended', 'alternate2'], ['alternate2', 'recommended', 'alternate1'],
  ['alternate1', 'alternate2', 'recommended'], ['alternate2', 'alternate1', 'recommended'],
];

function observationPosition(incident, layout, position) {
  const sourcePosition = layout === 2 ? incident.previousObservationOrder[position] : position;
  return incident.observationOrder.indexOf(sourcePosition);
}

function currentLayout(incident, state) {
  if (state.layout === dailyLayout) return state;
  const [area, row] = incident.id.split('-').map(Number);
  const prior = legacyChoiceOrders[((row - 1) * 5 + area * 7 + Math.floor((row - 1) / 6) * 3) % legacyChoiceOrders.length];
  const position = i => observationPosition(incident, state.layout, i);
  return { ...state, layout: dailyLayout, opened: state.opened.map(position),
    clue: state.clue === null ? null : position(state.clue),
    choice: state.layout === 2 || state.choice === null ? state.choice : incident.choiceOrder.indexOf(prior[state.choice]) };
}

export function restoreDailyDraft(incident, draft) {
  if (draft.layout === dailyLayout) return draft;
  return { ...currentLayout(incident, draft), expanded: draft.expanded.map(i => observationPosition(incident, draft.layout, i)) };
}
export function grade(incident, attempt) {
  const state = currentLayout(incident, attempt);
  return { action: incident.answer === state.choice, evidence: incident.clue === state.clue };
}

export function dailyHistory(events, index = dailyById) {
  const byCase = new Map();
  for (const event of events) {
    if (event.kind !== 'daily-attempt' || !validDailyAttempt(event.data) || !Object.hasOwn(index, event.data.caseId)) continue;
    const id = event.data.caseId;
    if (!byCase.has(id)) byCase.set(id, []);
    byCase.get(id).push({ ...event, data: currentLayout(index[id], event.data) });
  }
  return byCase;
}

export function recommend({ cases, events, pins, day }) {
  const pinned = pins[day];
  const index = Object.fromEntries(cases.map(incident => [incident.id, incident]));
  if (pinned && Object.hasOwn(index, pinned.id)) return pinned;
  if (!cases.length) return null;
  const yesterday = previousDay(day);
  const existingPins = Object.entries(pins).filter(([date, value]) => date < day && Object.hasOwn(index, value?.id))
    .sort(([left], [right]) => left.localeCompare(right));
  const attempts = dailyHistory(events, index);
  if (!existingPins.length && !attempts.size && index['01-01']) return { id: '01-01', reason: 'start' };
  const seen = new Map(existingPins.map(([date, value]) => [value.id, date]));
  for (const [id, rows] of attempts) {
    const played = rows.at(-1).data.day;
    if (!seen.has(id) || seen.get(id) < played) seen.set(id, played);
  }
  const unplayed = cases.filter(incident => !attempts.has(incident.id));
  const fresh = unplayed.filter(incident => !seen.has(incident.id));
  const pool = fresh.length ? fresh : unplayed.length ? unplayed : cases;
  const areas = new Map();
  for (const id of seen.keys()) {
    const group = index[id].group;
    areas.set(group, (areas.get(group) ?? 0) + 1);
  }
  if (pins[yesterday]?.reason !== 'practice' && unplayed.length) {
    const missed = [...attempts].flatMap(([id, entries]) => {
      const missed = entries.filter(entry => entry.data.day === yesterday)
        .map(entry => ({ at: entry.at, ...grade(index[id], entry.data) }))
        .filter(result => !result.action || !result.evidence);
      const latest = missed.at(-1);
      return latest ? [{ id, at: latest.at, focus: latest.action ? 'evidence' : 'action' }] : [];
    }).sort((a, b) => b.at - a.at || a.id.localeCompare(b.id));
    for (const source of missed) {
      const peer = unplayed.find(incident => incident.id === pairId(source.id));
      if (peer) return { id: peer.id, reason: 'practice', source: source.id, focus: source.focus };
    }
  }
  const compareDate = (a, b) => (seen.get(a.id) ?? '').localeCompare(seen.get(b.id) ?? '');
  const compareArea = (a, b) => (areas.get(a.group) ?? 0) - (areas.get(b.group) ?? 0);
  const [next] = [...pool].sort((a, b) => (unplayed.length ? compareArea(a, b) || compareDate(a, b) : compareDate(a, b))
    || a.id.localeCompare(b.id));
  const lessExposure = fresh.some(incident => compareArea(next, incident) < 0);
  return { id: next.id, reason: unplayed.length ? fresh.length ? lessExposure ? 'variety' : 'new' : 'unplayed' : 'revisit' };
}

export const paymentTiming = { wait: 1180, query: 8, transform: 2 };
export const paymentModel = { fileAt: 1170, settlementQuery: 10, minFileAt: 0, maxFileAt: 2000 };
export function simulatePayment(holdWhileWaiting, fileAt = paymentModel.fileAt) {
  if (!Number.isInteger(fileAt) || fileAt < paymentModel.minFileAt || fileAt > paymentModel.maxFileAt)
    throw new RangeError('File arrival is outside the model bounds.');
  // At time zero, settlements use all eight connections if they reserve early
  // or if the file has already arrived. Otherwise the payment has one slot.
  const settlementsFirst = holdWhileWaiting || fileAt === 0;
  const wait = settlementsFirst ? fileAt + paymentModel.settlementQuery : 0;
  const queryEnd = wait + paymentTiming.query;
  const finalSettlementAt = Math.max(fileAt, settlementsFirst ? 0 : queryEnd) + paymentModel.settlementQuery;
  return { wait, queryEnd, completedAt: queryEnd + paymentTiming.transform, finalSettlementAt };
}
