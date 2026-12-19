export const eventStart = 0;
export const deadline = 600;
export const midpoint = 300;
export const oldMessages = 90_000;
export const requests = 420_000;
export const defaultPlan = { start: 0, servers: 0, senders: 9, upgrade: false };
export const scenarios = [
  { id: 'early-2', first: 1000, last: 400, boot: 120 },
  { id: 'late-2', first: 400, last: 1000, boot: 120 },
  { id: 'early-5', first: 1000, last: 400, boot: 300 },
  { id: 'late-5', first: 400, last: 1000, boot: 300 },
];
export const scenarioById = Object.fromEntries(scenarios.map(spec => [spec.id, spec]));
export const planOK = plan => plan && typeof plan === 'object' && Object.keys(plan).length === 4
  && Number.isInteger(plan.start) && plan.start >= -5 && plan.start <= 5
  && Number.isInteger(plan.servers) && plan.servers >= 0 && plan.servers <= 8
  && Number.isInteger(plan.senders) && plan.senders >= 5 && plan.senders <= 12 && typeof plan.upgrade === 'boolean';

export function arrivalsAt(spec, second) {
  return second < eventStart || second >= deadline ? 0 : second < midpoint ? spec.first : spec.last;
}

export function secondsLabel(second) {
  const midnight = 12 * 3600 + second;
  const hours = Math.floor(midnight / 3600);
  const minutes = Math.floor(midnight / 60) % 60;
  return [hours, minutes, midnight % 60].map(value => String(value).padStart(2, '0')).join(':');
}

export function planLabel(plan) {
  return (plan.servers ? secondsLabel(plan.start * 60).slice(0, 5) + '에 서버 ' + plan.servers + '대 추가' : '기존 서버 4대')
    + ' · 발송 ' + plan.senders + '명 · ' + (plan.upgrade ? '상향 계약' : '기본 계약');
}

const initial = { time: 0, incoming: 0, reserved: 0, sent: 0, bookingQueue: 0, smsQueue: oldMessages,
  receivedTotal: 0, reservedTotal: 0, sentTotal: 0, bookingCapacity: 0, sendCapacity: 0 };

export function simulateEncore(spec, plan) {
  const ready = plan.start * 60 + spec.boot;
  const sendCapacity = Math.min(plan.senders * 100, plan.upgrade ? 1200 : 900);
  const timeline = [initial];
  let bookingMax = 0;
  let smsMax = oldMessages;
  let bookingFirst = null;
  let bookingClear = null;
  let smsEmpty = null;
  let smsReturns = null;
  let smsFinalClear = null;
  for (let second = 0; second < deadline; second++) {
    const prior = timeline[second];
    const incoming = arrivalsAt(spec, second);
    const bookingCapacity = (4 + (second >= ready ? plan.servers : 0)) * 100;
    const reserved = Math.min(prior.bookingQueue + incoming, bookingCapacity);
    const sent = Math.min(prior.smsQueue + reserved, sendCapacity);
    const row = { time: second + 1, incoming, reserved, sent,
      bookingQueue: prior.bookingQueue + incoming - reserved,
      smsQueue: prior.smsQueue + reserved - sent,
      receivedTotal: prior.receivedTotal + incoming,
      reservedTotal: prior.reservedTotal + reserved,
      sentTotal: prior.sentTotal + sent,
      bookingCapacity, sendCapacity };
    bookingMax = Math.max(bookingMax, row.bookingQueue);
    smsMax = Math.max(smsMax, row.smsQueue);
    if (bookingFirst === null && row.bookingQueue > 0) bookingFirst = row.time;
    if (bookingClear === null && prior.bookingQueue > 0 && row.bookingQueue === 0) bookingClear = row.time;
    if (smsEmpty === null && row.smsQueue === 0) smsEmpty = row.time;
    if (smsEmpty !== null && smsReturns === null && row.smsQueue > 0) smsReturns = row.time;
    if (prior.smsQueue > 0 && row.smsQueue === 0) smsFinalClear = row.time;
    timeline.push(row);
  }
  const final = timeline.at(-1);
  const serverMinutes = plan.servers * (10 - plan.start);
  const senderMinutes = plan.senders * 10;
  const usage = serverMinutes + senderMinutes;
  const metrics = {
    bookingMax, smsMax, bookingAtDeadline: final.bookingQueue, smsAtDeadline: final.smsQueue,
    ready: plan.servers ? ready : null, sendCapacity, serverMinutes, senderMinutes, usage,
    met: bookingMax === 0 && final.smsQueue === 0, reservedTotal: final.reservedTotal, sentTotal: final.sentTotal,
    firstUnsent: final.smsQueue > 0 ? final.sentTotal - oldMessages + 1 : null,
    firstUnprocessed: final.bookingQueue > 0 ? final.reservedTotal + 1 : null,
  };
  return { timeline, metrics, boundaries: { bookingFirst, bookingClear, smsEmpty, smsReturns, smsFinalClear } };
}

export function followRequest(result, id) {
  if (!Number.isInteger(id) || id < 1 || id > requests) return null;
  const reached = (key, n) => {
    const final = result.timeline.length - 1;
    if (result.timeline[final][key] < n) return null;
    let left = 1;
    let right = final;
    while (left < right) {
      const middle = Math.floor((left + right) / 2);
      if (result.timeline[middle][key] >= n) right = middle;
      else left = middle + 1;
    }
    return left - 1;
  };
  const arrival = reached('receivedTotal', id);
  const reserved = reached('reservedTotal', id);
  const sent = reached('sentTotal', oldMessages + id);
  return { id, arrival, reserved, sent, status: sent !== null ? 'sent' : reserved !== null ? 'sms' : 'booking' };
}

export function* encorePlans() {
  for (let start = -5; start <= 5; start++)
    for (let servers = 0; servers <= 8; servers++)
      for (let senders = 5; senders <= 12; senders++)
        for (const upgrade of [false, true]) yield { start, servers, senders, upgrade };
}

const targets = new Map();
export function encoreTarget(spec) {
  if (!targets.has(spec.id)) {
    let best = null;
    for (const plan of encorePlans()) {
      const { metrics } = simulateEncore(spec, plan);
      if (metrics.met && (!best || (best.upgrade && !plan.upgrade)
        || (best.upgrade === plan.upgrade && best.usage > metrics.usage))) {
        best = { upgrade: plan.upgrade, usage: metrics.usage };
      }
    }
    targets.set(spec.id, best);
  }
  return targets.get(spec.id);
}
