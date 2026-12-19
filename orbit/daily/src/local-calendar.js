export function localDay(date = new Date()) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, '0')).join('-');
}

export function previousDay(day) {
  const date = new Date(day + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

export function nextLocalMidnight(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime();
}

export function recordDate(at, now = new Date()) {
  const stamp = new Date(at);
  return new Intl.DateTimeFormat('ko-KR', {
    ...(stamp.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
    month: 'long', day: 'numeric',
  }).format(stamp);
}

export function recapTitle(at, now = new Date()) {
  return localDay(new Date(at)) === localDay(now) ? '오늘의 조사 기록' : recordDate(at, now) + ' 조사 기록';
}

export function mapTime(at, now = new Date()) {
  const stamp = new Date(at);
  const date = localDay(stamp);
  const day = localDay(now);
  const label = date === day ? '오늘' : date === previousDay(day) ? '어제' : '';
  const formatted = stamp.toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' });
  return label ? label + ' · ' + formatted : formatted;
}
