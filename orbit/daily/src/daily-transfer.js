import { validReadingPoint } from './reading-position.js';
import { dailyById, hasDaily, isDailyLayout, isDay, isOpened, paymentModel } from './daily-model.js';
import { experiments } from './daily-experiments.js';

export const dailyPrefix = 'orbit.daily.v1.';
const parse = raw => { try { return JSON.parse(raw); } catch { return null; } };
const integer = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
const timestamp = value => integer(value, 1, 8640000000000000);

export function cleanDailyDraft(id, value) {
  if (!hasDaily(id) || !value || !isDailyLayout(value.layout) || !isOpened(value.opened) || !isOpened(value.expanded)
    || !value.expanded.every(i => value.opened.includes(i)) || (value.clue !== null && !value.opened.includes(value.clue))
    || (value.choice !== null && !integer(value.choice, 0, 2))
    || (value.retry !== null && (typeof value.retry !== 'string' || value.retry.length > 80))
    || !Number.isFinite(value.position) || value.position < 0 || value.position > 100000) return null;
  const { layout, opened, expanded, clue, choice, retry, position, updated, focus, readingPoint, probe, fileAt, simulated } = value;
  const spec = experiments[id];
  const findings = { layout, opened, expanded, clue, choice, retry, position };
  if (validReadingPoint(readingPoint)) {
    const { id: pointId, top, width, height } = readingPoint;
    findings.readingPoint = { id: pointId, top, width, height };
  }
  if (timestamp(updated)) findings.updated = updated;
  if (typeof focus === 'string' && /^daily-[a-z0-9-]{1,60}$/.test(focus)) findings.focus = focus;
  if (spec && integer(probe, spec.min, spec.max)) findings.probe = probe;
  if (id === '01-01' && integer(fileAt, paymentModel.minFileAt, paymentModel.maxFileAt)) {
    findings.fileAt = fileAt;
    if (Array.isArray(simulated) && simulated.length <= 2) findings.simulated = simulated
      .filter(row => row?.fileAt === fileAt && ['hold', 'defer'].includes(row.plan))
      .map(({ plan }) => ({ plan, fileAt }));
  }
  return findings;
}

function cleanPin(value) {
  if (!value || !hasDaily(value.id) || !['start', 'practice', 'variety', 'new', 'unplayed', 'revisit'].includes(value.reason))
    return null;
  const { id, reason, source, focus } = value;
  return reason !== 'practice' ? { id, reason }
    : hasDaily(source) && ['action', 'evidence'].includes(focus) ? { id, reason, source, focus } : null;
}

function clean(key, value) {
  if (key.startsWith('draft.')) return cleanDailyDraft(key.slice(6), value);
  if (key.startsWith('day.') && isDay(key.slice(4))) return cleanPin(value);
  return null;
}

export function exportDaily(storage) {
  const items = {};
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index);
    if (!key?.startsWith(dailyPrefix)) continue;
    const name = key.slice(dailyPrefix.length);
    const value = clean(name, parse(storage.getItem(key)));
    if (value) items[name] = value;
  }
  return items;
}

export function dailyMergeChanges(incoming, storage) {
  if (incoming === undefined) return [];
  if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming) || Object.keys(incoming).length > 10000)
    throw new Error('사건 초안과 오늘 추천의 형식을 확인해 주세요.');
  return Object.entries(incoming).flatMap(([key, value]) => {
    const next = clean(key, value);
    if (!next) return [];
    const name = dailyPrefix + key;
    const raw = storage.getItem(name);
    const previous = clean(key, parse(raw));
    if (previous && (!Object.hasOwn(dailyById, key.slice(6)) || (next.updated ?? 0) <= (previous.updated ?? 0))) return [];
    return [{ name, raw, next }];
  });
}
