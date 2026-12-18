import {handoff, metric} from './model.js';

export const incidents = {
  midnight: {title:'자정 결제', payments:7, batches:4, batchMs:500, spacing:0, initialOffset:0},
  closing: {title:'마감 직전 정산', payments:4, batches:6, batchMs:320, spacing:0, initialOffset:1},
};
export const plans = {
  shared:'공유 · 먼저 온 순서',
  priority:'공유 · 동시 도착 시 결제 먼저',
  split1:'분리 · 결제 1 / 정산 3',
  split2:'분리 · 결제 2 / 정산 2',
  split3:'분리 · 결제 3 / 정산 1',
  hold1:'공유 · 정산 진입 1ms 보류',
  hold2:'공유 · 정산 진입 2ms 보류',
  hold50:'공유 · 정산 진입 50ms 보류',
  hold200:'공유 · 정산 진입 200ms 보류',
  hold300:'공유 · 정산 진입 300ms 보류',
  hold400:'공유 · 정산 진입 400ms 보류',
  hold500:'공유 · 정산 진입 500ms 보류',
};
export const reasons = {
  isolate:'정산이 먼저 와도 결제가 쓸 연결을 남겨요.',
  queue:'동시에 오면 먼저 처리할 요청을 골라요.',
  capacity:'결제와 정산이 각각 몇 차례 처리되는지 따져요.',
  timing:'요청이 들어오는 시각이 얼마나 확실한지 따져요.',
};
export const limits = [1000,300];
export const minOffset = -20;
export const maxOffset = 500;
const ids = ['F1-0001','F1-0002','F1-0003','F1-0004','F1-0005','F1-0006',
  'F2-0001','F2-0002','F2-0003','F2-0004','F2-0005','F2-0006','F2-0007'];
const own = (obj,key) => typeof key === 'string' && Object.hasOwn(obj,key);
const shape = (obj,keys) => obj && typeof obj === 'object' && !Array.isArray(obj)
  && Object.keys(obj).length === keys.length && keys.every(key => Object.hasOwn(obj,key));
const boundedText = (value,max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const number = (value,min,max) => Number.isInteger(value) && value >= min && value <= max;
export const validScenario = id => own(incidents,id);
export const validPlan = id => own(plans,id) || typeof id==='string' && /^hold(?:0|[1-9][0-9]{0,2})$/.test(id) && Number(id.slice(4))<=500;
export const planName = id => plans[id] ?? '공유 · 정산 진입 '+id.slice(4)+'ms 보류';
export const validOffset = offset => number(offset,minOffset,maxOffset);
export const validPrediction = value => value === null || number(value,0,10000);
export const validEvidence = id => id === null || ids.includes(id);
export const requestName = id => id && (id[1] === '1' ? '정산 ' : '결제 ') + Number(id.slice(3));

export function validProposal(value) {
  return Boolean(shape(value,['plan','reason','assumption','paymentMs','batchMs','question'])
    && validPlan(value.plan) && boundedText(value.reason,240) && boundedText(value.assumption,240)
    && value.paymentMs !== null && validPrediction(value.paymentMs)
    && value.batchMs !== null && validPrediction(value.batchMs) && boundedText(value.question,240));
}

export function decodeProposal(raw) {
  if (typeof raw !== 'string' || raw.length > 4096) throw new Error('응답은 4,096자 이내의 JSON으로 붙여 넣어 주세요.');
  let result;
  try {
    result = JSON.parse(raw.trim().replace(/^\x60\x60\x60(?:json)?\s*|\s*\x60\x60\x60$/gi,''));
  } catch {
    throw new Error('JSON을 읽을 수 없어요. 코드 블록이나 JSON 본문을 붙여 넣어 주세요.');
  }
  if (!validProposal(result)) throw new Error('연결 운영안, 두 예상 시간(ms), 이유, 가정, 다음 질문을 확인해 주세요.');
  return result;
}

export function experiment(id, offset, plan) {
  const incident = incidents[id];
  const split = plan.startsWith('split') ? Number(plan.at(-1)) : 2;
  const hold = plan.startsWith('hold') ? Number(plan.slice(4)) : 0;
  const side = plan.startsWith('hold') ? 'C' : ({shared:'A',priority:'C'}[plan] ?? 'B');
  const rows = handoff({count:incident.batches,payments:incident.payments,split,
    payDelay:Math.max(0,offset),batchAt:Math.max(0,-offset),batchMs:incident.batchMs,spacing:incident.spacing,hold,trackLanes:true})[side];
  const measures = limits.map((limit,flow) => ({limit,max:metric(rows,flow).max,
    late:rows.filter(row => row.flow === flow && row.end-row.at > limit)}));
  return {rows,measures};
}

export function boundary(id,plan) {
  let previous = experiment(id,minOffset,plan);
  let found = null;
  for (let offset=minOffset+1; offset<=20; offset++) {
    const after = experiment(id,offset,plan);
    const beforeMs = previous.measures[1].max;
    const afterMs = after.measures[1].max;
    const jump = Math.abs(afterMs-beforeMs);
    if (jump && (!found || jump>found.jump)) {
      const source = afterMs>beforeMs ? after : previous;
      const row = source.rows.findLast(row => row.flow === 1 && row.end-row.at === Math.max(beforeMs,afterMs));
      found = {before:offset-1,after:offset,beforeMs,afterMs,jump,row:row.id,offset:afterMs>beforeMs?offset:offset-1};
    }
    previous = after;
  }
  return found;
}

export function resultKind(run) {
  return Number(run.measures[1].late.length>0) + 2*Number(run.measures[0].late.length>0);
}

export function ranges(max, classify) {
  const result = [];
  for (let value=0; value<=max; value++) {
    const kind = classify(value);
    const last = result.at(-1);
    if (last?.kind===kind) last.end = value;
    else result.push({start:value,end:value,kind});
  }
  return result;
}

export function coverage(id,plan) {
  const groups=ranges(maxOffset,offset=>resultKind(experiment(id,offset,plan)));
  return {passed:groups.filter(group=>group.kind===0).reduce((sum,group)=>sum+group.end-group.start+1,0),
    total:maxOffset+1, firstMiss:groups.find(group=>group.kind!==0)?.start??null};
}

export function validQuery(value) {
  if (!shape(value,['scenario','offset','mine','evidence','previous']) || !validScenario(value.scenario)
    || !validOffset(value.offset) || !validPlan(value.mine) || !validEvidence(value.evidence)) return false;
  if (value.evidence === null) return value.previous === null;
  return validPlan(value.previous) && experiment(value.scenario,value.offset,value.previous).rows.some(row => row.id === value.evidence);
}

export function makePrompt(query) {
  if (!validQuery(query)) throw new TypeError('Invalid experiment selection');
  const {scenario,offset,mine,evidence,previous} = query;
  const {payments,batches,batchMs,spacing} = incidents[scenario];
  const arrival = {payment:Math.max(offset,0),batch:Math.max(-offset,0)};
  const base = [
    'Orbit 모의실험의 설계 검토 동료입니다. 이유, 가정, 확인 질문은 짧고 자연스러운 한국어로 쓰세요. payment는 결제, batch는 정산이라고 부르세요.',
    'JSON 키는 plan, paymentMs, batchMs, reason, assumption, question입니다. reason, assumption, question은 각각 한국어 한 문장으로 90자 안에 쓰세요.',
    '조건은 고정입니다. 결제 '+payments+'건은 건당 100ms를 쓰고 첫 요청이 '+arrival.payment+'ms에 도착합니다. 결제 목표는 300ms입니다.',
    '정산 '+batches+'건은 건당 '+batchMs+'ms를 쓰고 첫 요청이 '+arrival.batch+'ms에 도착합니다. 정산 목표는 1000ms입니다.',
    '결제 목표 300ms와 정산 목표 1000ms를 바꾸거나 뒤섞지 마세요. paymentMs는 전체 결제의 최장 소요 시간, batchMs는 전체 정산의 최장 소요 시간입니다. 둘 다 도착부터 완료까지 센 정수 밀리초입니다.',
    'DB 연결은 4개입니다. 시작한 작업은 중간에 끊을 수 없습니다. 각 종류 안에서 요청 도착 간격은 '+spacing+'ms입니다. 먼저 도착한 요청이 먼저 줄을 섭니다.',
    'shared는 동시 도착 시 정산 먼저, priority는 동시 도착 시 결제 먼저입니다. 공유 정책은 연결을 비워 두지 않습니다. split1, split2, split3은 결제에 각각 1, 2, 3개를 전용으로 주고 나머지는 정산에 줍니다.',
    'hold1, hold2, hold50, hold200, hold300, hold400, hold500은 priority처럼 연결을 공유합니다. 정산은 코드의 숫자만큼 도착 이후 DB 줄 진입을 보류합니다. 정산의 목표 시간은 원래 도착부터 잽니다. 사용자는 보류를 0~500ms 사이에서 조절할 수 있습니다.',
    '현재 운영자의 설계는 '+mine+'입니다. plan에 시험할 운영안 코드를 넣고 그 이유와 필요한 가정을 쓰세요. 두 목표를 모두 지키기 어렵다면 어느 조건에서 어느 목표가 깨지는지 설명하세요. 다음에 확인할 질문 하나를 쓰세요.',
  ];
  if (scenario==='closing') base.push('추가 운영 조건: 정산 첫 요청의 도착을 0ms로 보면 결제가 0~500ms 사이 어느 정수 시각에 올지 미리 모릅니다. 지금 주어진 입력 하나를 검토하되, 같은 설계가 이 범위에서 깨질 조건도 짚으세요.');
  if (evidence) {
    const run = experiment(scenario,offset,previous);
    const row = run.rows.find(r => r.id === evidence);
    const visit = row.visits[0];
    base.push('운영자가 '+previous+'의 모의 계산 결과를 근거로 다시 묻습니다. '+requestName(evidence)+'('+evidence+')의 도착은 '
      +row.at+'ms, DB 줄 진입은 '+visit.enter+'ms, 처리 시작은 '+visit.start+'ms, 완료는 '+row.end
      +'ms입니다. 바로 앞에서 연결을 비운 요청은 '+(requestName(visit.releasedBy)??'없음')+'입니다. 최장 결제 '
      +run.measures[1].max+'ms, 최장 정산 '+run.measures[0].max+'ms로 계산됐습니다. 이 근거를 이유에 반영하고 유지하거나 개선할 설계를 제안하세요.');
  }
  return base.join('\n');
}

export const validSource = source => ['live','example','gemini','paste'].includes(source);
export const validAdvice = value => value === null || Boolean(
  shape(value,['proposal','source','offset',...(value?.context?['context']:[])])
  && validProposal(value.proposal) && validSource(value.source) && validOffset(value.offset)
  && (!value.context || validQuery(value.context) && value.context.offset===value.offset));
function validTrace(trace,{scenario,offset,mine,advice,compared}) {
  if (trace===null) return true;
  if (!shape(trace,['side','id','time']) || !['mine','advice'].includes(trace.side) || trace.side==='advice'&&!compared) return false;
  const row=experiment(scenario,offset,trace.side==='mine'?mine:advice.proposal.plan).rows.find(row=>row.id===trace.id);
  return row && number(trace.time,0,row.end);
}
export function validForecasts(value) {
  return Array.isArray(value) && value.length<=16 && value.every(entry=>shape(entry,['mine','offset','value'])
    && validPlan(entry.mine) && validOffset(entry.offset) && entry.value!==null && validPrediction(entry.value))
    && new Set(value.map(entry=>entry.mine+'/'+entry.offset)).size===value.length;
}
export function validReview(value) {
  const extended=Boolean(value && Object.hasOwn(value,'trace'));
  return Boolean(shape(value,['scenario','offset','mine','prediction','reason','evidence','advice','compared','first','exposure',
      ...(extended?['trace','offer']:[]),...(value && Object.hasOwn(value,'forecasts')?['forecasts']:[])])
    && validScenario(value.scenario) && validOffset(value.offset) && validPlan(value.mine)
    && validPrediction(value.prediction) && own(reasons,value.reason) && validEvidence(value.evidence)
    && validAdvice(value.advice) && typeof value.compared==='boolean' && (!value.compared||value.advice!==null)
    && (value.first===null || shape(value.first,['mine','offset','reason','seen','measured',
      ...(value.first&&Object.hasOwn(value.first,'prediction')?['prediction']:[])]) && validPlan(value.first.mine)
      && validOffset(value.first.offset) && own(reasons,value.first.reason) && typeof value.first.seen==='boolean'
      && typeof value.first.measured==='boolean' && (!Object.hasOwn(value.first,'prediction')||validPrediction(value.first.prediction)))
    && ['before','after','unseen'].includes(value.exposure)
    && (!extended || validAdvice(value.offer) && validTrace(value.trace,value))
    && (!Object.hasOwn(value,'forecasts') || validForecasts(value.forecasts)
      && (value.forecasts.find(entry=>entry.mine===value.mine&&entry.offset===value.offset)?.value??null)===value.prediction)
    && (!value.evidence || experiment(value.scenario,value.offset,value.mine).rows.some(row => row.id===value.evidence)));
}

