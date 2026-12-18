import {calculate, defaults, goal, metric} from './model.js';

export const trackedRequest = 'F2-0001';
export const labels = {
  concert: ['공연 알림', '인증'],
  handoff: ['정산', '결제'],
};
export const stageNames = {web: '예매 웹', login: '로그인 API', sms: '문자 발송'};
export const initialShift = {
  scene: 'trace', time: 2830, trace: null, concert: 'A', allocation: 0, payments: 6, payDelay: 0,
  forecast: '', request: trackedRequest, runs: [], transfer: null, saved: false,
};
export const handoffPlan = allocation => allocation === 0 ? 'A' : allocation === 4 ? 'C' : 'B';
export const planName = (incident, plan) => incident === 'concert'
  ? {A: '두 자리 공유', B: '인증 한 자리 전용', C: '인증부터 발송'}[plan]
  : plan === 0 ? '네 연결 공유' : plan === 4 ? '공유 · 결제 먼저' : '정산 ' + (4 - plan) + ' / 결제 ' + plan;

export function shiftParams(incident, allocation = 0, payments = 6, payDelay = 0) {
  const p = defaults(incident);
  return incident === 'concert' ? p : {...p, split: allocation >= 1 && allocation <= 3 ? allocation : 2, payments, ...(payDelay ? {payDelay} : {})};
}

function makeReplay(incident, plan, payments, payDelay) {
  const p = shiftParams(incident, plan, payments, payDelay);
  const side = incident === 'concert' ? plan : handoffPlan(plan);
  const rows = calculate(incident, p)[side];
  const format = incident === 'concert' ? ['sms', 'otp'] : ['db', 'batch', 'pay'];
  const pools = incident === 'concert'
    ? plan === 'B' ? [['sms', 1], ['otp', 1]] : [['sms', 2]]
    : side === 'B' ? [['batch', 4 - plan], ['pay', plan]] : [['db', 4]];
  const visits = rows.flatMap(row => row.visits.filter(v => format.includes(v.node)).map(v => ({...v, row})));
  return {
    rows, side, p, sameTimePriority: incident === 'handoff' && side === 'C',
    points: [...new Set([0, ...rows.map(r => r.at), ...visits.flatMap(v => [v.enter, v.start, v.end]).filter(Number.isFinite)])].sort((a,b) => a-b),
    lanes: pools.flatMap(([pool, count]) => assignLanes(visits.filter(v => v.node === pool), pool, count)),
    visits,
    metrics: [0, 1].map(flow => metric(rows, flow)),
    goals: goal(incident, rows),
    first: rows.find(r => r.id === trackedRequest),
    end: Math.max(...rows.map(r => r.end)),
  };
}

const allReplays = new Map();
export function replay(incident, plan, payments = 6, payDelay = 0) {
  const key = [incident, plan, payments, payDelay].join('/');
  if (!allReplays.has(key)) allReplays.set(key, makeReplay(incident, plan, payments, payDelay));
  return allReplays.get(key);
}

function assignLanes(visits, pool, count) {
  // The engine models interchangeable slots. Give them stable screen positions
  // by placing each processed interval in the first lane free at its start.
  const lanes = Array.from({length: count}, () => ({pool, visits: []}));
  for (const visit of [...visits].sort((a,b) => a.start-b.start || a.row.id.localeCompare(b.row.id))) {
    if (visit.start === null) continue;
    lanes.find(lane => (lane.visits.at(-1)?.end ?? 0) <= visit.start).visits.push(visit);
  }
  return lanes;
}

export function snapshot(r, time) {
  return {
    active: r.lanes.map(lane => ({pool: lane.pool, working: lane.visits.find(v => v.start <= time && time < v.end)})),
    queue: r.visits.filter(v => v.enter <= time && time < (v.start ?? v.end))
      .sort((a,b) => a.enter-b.enter || (r.sameTimePriority ? b.row.flow-a.row.flow : 0) || a.row.id.localeCompare(b.row.id)),
    future: r.visits.filter(v => time < v.enter).length,
    done: r.rows.filter(row => row.end <= time),
  };
}
export const passes = r => r.goals.every(g => g.exceeded === 0);
export const ticket = (incident, r) => ({
  concert: ['N', 'OTP'],
  handoff: ['S', 'P'],
})[incident][r.flow] + '‑' + r.id.slice(-2);
export const duration = (incident, ms) => incident === 'concert'
  ? (ms / 1000).toFixed(3) + '초' : ms + 'ms';
