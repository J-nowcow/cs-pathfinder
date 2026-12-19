import {base, publicState} from './journal.js';
import {attachStage, stageMarkup, ticketStatus} from './shift-stage.js';
import {
  initialShift, trackedRequest, stageNames, labels, planName, replay, passes, ticket, duration,
} from './shift-model.js';

const storageKey = 'orbit.paths.shift.v1';
const control = (text, action, value = '', attributes = '') =>
  '<button type="button" data-shift="' + action + '" data-value="' + value + '" ' + attributes + '>' + text + '</button>';
const primary = 'class="shift-primary"';
const toggle = yes => 'aria-pressed="' + yes + '"';
const conditionKey = (plan, payments, delay) => [plan, payments, delay].join('/');
const statusText = goal => goal.exceeded === 0 ? '목표 안' : '목표 초과 ' + goal.exceeded + '건';

function readShift() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (saved && ['trace', 'concert', 'handoff', 'recap'].includes(saved.scene) && Array.isArray(saved.runs)) {
      return {...structuredClone(initialShift), ...saved};
    }
  } catch { /* Continue with a fresh workbench. */ }
  return structuredClone(initialShift);
}

export function createShift(main, {record, notify, explore}) {
  let state = readShift();
  let frame = 0;
  let running = false;
  let openDetails = false;
  let carryFocus = null;
  let stage = null;
  let forecastPrompt = false;
  const $ = selector => main.querySelector(selector);
  const show = () => main.dataset.page === 'first';
  const incident = () => ['handoff','recap'].includes(state.scene) ? 'handoff' : 'concert';
  const plan = () => incident() === 'concert' ? state.concert : state.allocation;
  const current = () => replay(incident(), plan(), state.payments, state.payDelay);
  const format = ms => duration(incident(), ms);
  const latest = () => state.runs.findLast(r => r.incident === incident() && r.key === conditionKey(plan(), state.payments, state.payDelay));
  const maxTime = () => current().end;
  const hasSeven = () => state.runs.some(r => r.incident === 'handoff' && r.payments === 7 && r.plan !== 4);
  const hasPriority = () => state.runs.some(r => r.incident === 'handoff' && r.plan === 4 && r.payments === 7 && !r.payDelay && passes(replay('handoff', 4, 7)));
  const idFor = (inc, id) => ticket(inc, {id, flow: Number(id[1]) - 1});
  const name = (inc, row) => labels[inc][row.flow] + ' ' + ticket(inc,row);
  const currentTrace = () => current().rows.find(r => r.id === state.request) ?? current().first;

  function save() {
    try { localStorage.setItem(storageKey, JSON.stringify(state)); }
    catch { /* The workbench remains usable in memory. */ }
  }
  function closeStage() { stage?.close(); stage=null; }

  function stop() {
    cancelAnimationFrame(frame);
    if (!running) return;
    running = false;
    const button = $('[data-shift="play"]');
    if (button) button.textContent = '▶ 재생';
    save();
  }
  function context() {
    const r = current();
    const visit = currentTrace();
    return {...base(incident()), p:r.p, side:r.side, time:state.time, request:visit.id, checked:state.scene !== 'trace',
      stage: state.scene==='trace' && state.trace ? visit.visits.findIndex(v => v.node === state.trace) : null,
      view:'trace', topics:['queue']};
  }
  function phaseRail() {
    return '<nav class="shift-phases" aria-label="사건 이동">'
      + control('공연 예매','phase','concert', state.scene === 'trace' || state.scene === 'concert' ? 'aria-current="step"' : '')
      + '<span aria-hidden="true">→</span>'
      + control('자정 결제','phase','handoff', state.scene === 'handoff' ? 'aria-current="step"' : '')
      + '<span aria-hidden="true">→</span>'
      + control('복기','phase','recap', state.scene === 'recap' ? 'aria-current="step"' : state.runs.some(r=>r.incident==='handoff')?'':'disabled')
      + '</nav>';
  }

  function ticketBody() {
    const row = currentTrace();
    const focus = incident() === 'concert' ? (row.flow?'로그인 인증 문자':'공연 알림 문자') : labels.handoff[row.flow] + ' 요청';
    return '<div class="shift-ticket"><div class="shift-ticket-main"><small>' + focus + '</small>'
      + '<strong>' + ticket(incident(),row) + '</strong><span id="shift-ticket-state"></span></div>'
      + '<div class="shift-ticket-stub"><span>도착 시각</span><b>' + format(row.at) + '</b><span>대기 시간</span><b id="shift-ticket-wait"></b></div></div>';
  }
  function controlGoals() {
    return '<p class="shift-control-goals"><b>운영 목표</b><span>'
      + (incident()==='concert'?'인증 3초 이내 · 알림 11초 이내':'결제 300ms 이내 · 정산 1,000ms 이내')
      + '</span></p>';
  }
  function incidentBrief() {
    const concert = incident() === 'concert';
    const header = concert
      ? '<p class="shift-desk-name">공연 예매 · 문자 발송</p><h1>예매는 열렸는데<br>문자가 안 와요.</h1>'
      : '<p class="shift-desk-name">자정 배치 · 결제 DB</p><h1>정산 작업이 시작되자<br>결제가 밀려요.</h1>';
    const facts = concert
      ? '<p>공연 알림 18건과 인증 4건이 발송 자리 두 곳을 써요.</p>'
      : '<p>정산 4건은 연결을 <b>500ms</b>, 결제 ' + state.payments + '건은 <b>100ms</b>씩 써요.</p>'
        + '<p>' + (state.payDelay ? '정산은 0ms, 결제는 1ms에 도착해요.' : '모두 0ms에 도착해요. 연결은 4개예요.') + '</p>';
    return '<aside class="shift-brief" data-incident="'+incident()+'"><div class="shift-brief-story">' + header + facts
      + '</div><div class="shift-brief-ticket"><div class="shift-print" aria-hidden="true"></div>' + ticketBody() + '</div>'
      + (concert?'<p id="shift-customer-reply" class="shift-customer-reply" hidden><b>OTP‑01 · 고객 응답</b><span>“문자 왔어요. 이제 예매할게요.”</span></p>':'')
      + (state.scene==='trace'?controlGoals():'') + '<div class="shift-brief-foot">' + (concert
        ? '<span>운영 목표</span><span><b>인증</b> 모든 건 3초 이내<br><b>공연 알림</b> 모든 건 11초 이내</span>'
        : '<span>운영 목표</span><span><b>결제</b> 모든 건 300ms 이내<br><b>정산</b> 모든 건 1,000ms 이내</span>') + '</div></aside>';
  }

  function traceControls() {
    if (state.scene !== 'trace') return '';
    const chosen = state.trace;
    return '<section class="shift-trace"><p><b>OTP‑01은 어디서 시간을 썼을까요?</b> 구간을 눌러 그때로 이동하세요.</p>'
      + '<div class="shift-steps">' + Object.entries(stageNames).map(([key,label],i) =>
        control('<span>0' + (i+1) + '</span>' + label, 'inspect', key, toggle(chosen === key))).join('') + '</div>' + investigation() + '</section>';
  }

  function timeline() {
    const end=maxTime();
    const interval = incident()==='concert'?(end>14000?5000:4000):end>1250?500:250;
    const ticks = [0,...Array.from({length:Math.floor(end/interval)},(_,i)=>(i+1)*interval).filter(t=>t>=end*.18&&t<=end*.8),end];
    return '<div class="shift-time"><div class="shift-clockline"><label for="shift-time">사건 시각</label><output id="shift-clock" for="shift-time"></output></div>'
      + '<input type="range" id="shift-time" min="0" max="' + maxTime() + '" step="1" value="' + state.time + '">'
      + '<div class="shift-ticks" aria-hidden="true">' + ticks.map(n=>'<span style="--pos:'+n/end*100+'%">'+format(n)+'</span>').join('') + '</div>'
      + '<div class="shift-time-buttons">' + control('▶ 재생','play') + control('이전 변화','step','-1') + control('다음 변화','step','1')
      + control('마지막 완료','settle') + '</div></div>';
  }
  function workbench() {
    const title = incident() === 'concert' ? '문자 발송 작업대' : 'DB 연결 작업대';
    const policy = planName(incident(), plan());
    return '<section class="shift-work" aria-label="' + title + '"><div class="shift-work-head"><h2>' + title + '</h2><span>' + policy + '</span></div>'
      + traceControls() + (state.scene==='concert'?decisions():'') + stageMarkup(incident(),current()) + proof() + timeline() + (state.scene==='trace'||state.scene==='concert'?'':decisions()) + '</section>';
  }

  function investigation() {
    const v = replay('concert','A').first.visits;
    if (!state.trace) return '<div class="shift-finding"><details><summary>단서가 필요해요</summary><p>줄에서 OTP‑01을 눌러 발송 기록을 열 수 있어요.</p></details></div>';
    const visit = v.find(x=>x.node===state.trace);
    if (state.trace !== 'sms') return '<div class="shift-finding" role="status"><p><b>' + stageNames[state.trace] + '</b>에는 '
      + format(visit.enter) + '에 들어와 기다리지 않고 ' + format(visit.end) + '에 나갔어요. 다음 구간에서 어느 줄에 섰는지 보세요.</p>'
      + control('문자 발송 구간 보기','inspect','sms') + '</div>';
    const wait = visit.start - visit.enter;
    return '<div class="shift-finding" role="status"><p><b>발송 대기 ' + format(wait) + '</b> · 두 자리가 찬 상태에서 OTP‑01 앞에 알림 '
      + visit.ahead + '건이 있었어요.</p><p>OTP‑01은 ' + format(visit.enter) + '에 줄을 섰고 ' + format(visit.start) + '에 자리를 얻었어요.</p>'
      + '<div class="shift-actions">' + control('OTP‑01이 자리를 얻는 순간','jump',visit.start)
      + control('발송 방식 바꾸기','tune','',primary) + '</div></div>';
  }

  function policyChoices() {
    if (incident() === 'concert') return '<div class="shift-selection" aria-label="발송 방식">'
      + ['A','B','C'].map(k => control(planName('concert', k),'policy',k,toggle(state.concert === k))).join('') + '</div>';
    const alternatives = hasSeven() ? [0,1,2,3,4] : [0,1,2,3];
    return '<fieldset class="shift-allocate"><legend>연결 4개를 어떻게 쓸까요?</legend><div class="shift-selection" aria-label="네 연결의 배분">'
      + alternatives.map(k => control(planName('handoff', k),'allocate',k,toggle(state.allocation === k))).join('')
      + '</div></fieldset>';
  }
  function decisions() {
    const run = latest();
    const concert = incident() === 'concert';
    const forecast = state.forecast;
    const forecastUI = concert ? '' : '<div class="shift-forecast"><span>두 목표를 모두 지킬까요?</span><div class="shift-selection">'
      + control('지킬 것 같아요','forecast','yes',toggle(forecast==='yes')) + control('놓칠 것 같아요','forecast','no',toggle(forecast==='no')) + '</div>'
      + (forecastPrompt?'<p class="shift-forecast-prompt" role="status">운영하기 전에 두 목표를 지킬지 골라 보세요.</p>':'') + '</div>';
    const extra = concert ? '' : '<div class="shift-changes"><div>' + control(state.payments === 6 ? '결제 한 건 더 받기 (+1)' : '결제 6건 조건으로', 'count', '', state.payments === 6 && !state.runs.some(r=>r.incident==='handoff'&&r.payments===6)?'disabled':'')
      + '<span> 결제 <b>' + state.payments + '건</b></span></div>'
      + (hasPriority() && state.allocation === 4 && state.payments === 7
        ? control(state.payDelay ? '결제도 0ms에 받기' : '결제 도착만 1ms 늦추기','delay') : '') + '</div>';
    return '<section class="shift-decide" aria-label="' + (concert ? '발송 방식 실험' : '연결 배분 실험') + '">'
      + (concert ? '<h2 tabindex="-1">같은 문자, 다른 발송 방식</h2>' : '') + policyChoices() + controlGoals() + forecastUI
      + '<div class="shift-actions">' + control(run ? '이 조건 다시 흘려보내기' : concert ? '같은 문자 다시 흘려보내기' : '이 배분으로 운영하기','run','',primary)
      + (concert && run && !passes(current()) ? '<span>다른 방식을 골라 다시 돌려 보세요.</span>' : '') + '</div>'
      + (run?compactResult():'') + extra + '</section>';
  }

  function comparisonBaseline() {
    if (incident()==='concert') return {r:replay('concert','A'),label:'기준 두 자리 공유'};
    if (state.payDelay) return {r:replay('handoff',4,7),label:'기준 결제 먼저 · 두 업무 0ms 도착'};
    if (state.payments===7 && state.allocation>=1 && state.allocation<=3) {
      return {r:replay('handoff',state.allocation,6),label:'기준 같은 배분 · 결제 6건'};
    }
    return {r:replay('handoff',0,state.payments),label:'기준 네 연결 공유 · 정산 먼저'};
  }

  function proof() {
    if(state.proof!==state.request) return '';
    const row=currentTrace(), v=current().visits.find(entry=>entry.row.id===row.id);
    const wait=v.start-v.enter;
    return '<p class="shift-stage-proof" id="shift-proof" tabindex="-1"><b>'+ticket(incident(),row)+'</b> · '
      +'대기 '+format(wait)+' · '+format(v.start)+'에 처리 시작 · '+format(v.end)+'에 완료</p>';
  }

  function compactResult() {
    const r=current();
    const before=comparisonBaseline().r.metrics;
    const inc=incident();
    const metrics=[1,0].map(i=>'<span>'+labels[inc][i]+' 최장 <b>'+format(before[i].max)
      +' → '+format(r.metrics[i].max)+'</b></span>').join('');
    const firstMiss=r.rows.filter(row=>row.end-row.at>r.goals[row.flow].limit)
      .sort((a,b)=>(a.at+r.goals[a.flow].limit)-(b.at+r.goals[b.flow].limit)||a.end-b.end||a.id.localeCompare(b.id))[0];
    const trace=firstMiss?control(ticket(inc,firstMiss)+' 지연 추적','request',firstMiss.id):'';
    const forward=inc==='concert'&&passes(r)?control('정산과 결제에 적용하기','phase','handoff',primary)
      :inc==='handoff'&&hasPriority()?control('내가 한 선택 복기','phase','recap',primary):'';
    return '<div class="shift-compact-result'+(passes(r)?' shift-win':'')+'"><div><b>'
      +(passes(r)?'두 목표를 지켰어요':'목표를 놓친 요청이 있어요')+'</b><div>'+metrics+'</div>'+(inc==='concert'&&r.goals[0].exceeded?' <small>공연 알림 18건 중 '+r.goals[0].exceeded+'건이 11초를 넘겼어요.</small>':'')+'</div>'+trace+forward+'</div>';
  }

  function comparisonRows(r, baseline) {
    const inc = incident();
    const measures = inc === 'concert'
      ? [['첫 인증 OTP‑01', baseline.first.end-baseline.first.at, r.first.end-r.first.at, null, null],
        ['인증 4건 중 최장', baseline.metrics[1].max,r.metrics[1].max,r.goals[1].limit,r.goals[1]],
        ['알림 18건 중 최장', baseline.metrics[0].max,r.metrics[0].max,r.goals[0].limit,r.goals[0]]]
      : [['결제 '+state.payments+'건 중 최장',baseline.metrics[1].max,r.metrics[1].max,r.goals[1].limit,r.goals[1]],
        ['정산 4건 중 최장',baseline.metrics[0].max,r.metrics[0].max,r.goals[0].limit,r.goals[0]]];
    const max = Math.max(inc==='concert' ? 17500 : 2100, ...measures.flatMap(row=>row.slice(1,3)));
    return measures.map(([label,before,after,limit,outcome])=>{
      const bars = [[before,'before'],[after,'current']].map(([ms,kind])=>'<div class="shift-measure '+kind+'"><i style="--value:'+ms/max*100+'%"></i><b>'+format(ms)+'</b></div>').join('');
      return '<div class="shift-measure-row"><div><b>'+label+'</b>'
        +(limit?'<small class="'+(outcome.exceeded?'shift-fail':'shift-ok')+'">'+format(limit)+' 이내 · '+statusText(outcome)+'</small>':'<small>같은 고객의 전후 비교</small>')+'</div><div class="shift-bars">'+bars+'</div></div>';
    }).join('');
  }

  function measurementNote(run, r) {
    if (incident() === 'concert') {
      if (passes(r)) return 'OTP‑01은 발송 중이던 알림이 끝나자 빈 자리에서 먼저 나갔어요.';
      if (run.plan === 'B') return '인증은 빨라졌어요. 알림은 한 자리에서만 나가면서 11초를 넘긴 고객이 생겼어요.';
      return '두 자리를 함께 쓰면 알림은 목표 안에 들어와요. 뒤에 들어온 인증은 그 줄을 그대로 기다려요.';
    }
    const prefix = run.forecast ? ((run.forecast === 'yes') === passes(r) ? '예상과 같아요. ' : '예상과 달라요. ') : '';
    if (run.payDelay) return prefix + '0ms에 정산 4건이 연결을 모두 잡았어요. 1ms에 온 결제는 정산을 끊을 수 없어서 500ms까지 기다렸어요. 마지막 결제는 700ms에 끝났어요. 도착부터 완료까지 699ms가 걸렸어요.';
    if (run.plan === 4) return prefix + '동시에 도착한 요청 중 결제부터 연결을 얻었어요. 먼저 끝난 결제가 내준 자리에 남은 결제와 정산이 이어서 들어갔어요.';
    if (passes(r)) return prefix + '두 연결이 결제 6건을 세 번에 나눠 끝냈어요. 나머지 두 연결은 정산 4건을 두 번에 나눠 끝냈어요.';
    if (run.plan === 0) return prefix + '정산 4건이 연결을 먼저 채웠어요. 결제는 한 자리도 얻지 못한 채 500ms를 기다렸어요.';
    return prefix + (r.goals[1].exceeded
      ? '결제에 남긴 자리로는 300ms 안에 모두 끝내지 못했어요. 연결을 옮기면 정산에 걸리는 시간도 바뀌어요.'
      : '결제는 제시간에 끝났지만 정산은 남은 연결에서 차례를 기다리다 1,000ms를 넘겼어요.');
  }
  function measurements(run) {
    const r = current();
    const {r:baseline,label}=comparisonBaseline();
    return '<section class="shift-results shift-readout" aria-label="운영 결과"><h3>기준과 현재 비교</h3>'
      + '<p>' + measurementNote(run,r) + '</p>'
      + '<div class="shift-legend"><span>'+label+'</span><span>현재 '+planName(incident(),plan())
      + (incident()==='handoff'?' · 결제 '+state.payments+'건'+(state.payDelay?' · 1ms 도착':''):'')+'</span></div>'
      + comparisonRows(r,baseline) + (incident()==='handoff' && state.payments===7 && hasSeven() ? counterfactual() : '')
      + '<div class="shift-actions">' + control('요청별 기록 보기','ledger','', 'aria-expanded="'+openDetails+'" aria-controls="shift-ledger"') + '</div>'
      + '<div id="shift-ledger" '+(openDetails?'':'hidden')+'>' + ledger(r) + '</div></section>';
  }

  function ledger(r) {
    return '<div class="shift-ledger"><table><caption>현재 방식 · 요청 시각은 사건 시작 기준</caption>'
      + '<thead><tr><th scope="col">요청</th><th scope="col">도착</th><th scope="col">자리 진입</th><th scope="col">완료</th><th scope="col">도착 후</th></tr></thead><tbody>'
      + [...r.rows].sort((a,b)=>a.id.localeCompare(b.id)).map(row => {
        const v = r.visits.find(v=>v.row.id===row.id);
        const attrs = 'aria-label="' + name(incident(),row) + ' 추적" ' + toggle(state.request===row.id);
        return '<tr><th scope="row">'+control(ticket(incident(),row),'request',row.id,attrs)+'</th><td>'+format(row.at)+'</td><td>'+format(v.start)
          +'</td><td>'+format(row.end)+'</td><td>'+format(row.end-row.at)+'</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  function counterfactual() {
    return '<details class="shift-counter"><summary>결제 7건에서 기존 네 가지 방식 비교</summary><table><thead><tr><th scope="col">방식</th><th scope="col">결제 최장</th><th scope="col">정산 최장</th></tr></thead><tbody>'
      + [0,1,2,3].map(k=>{
        const r=replay('handoff',k,7);
        return '<tr><th scope="row">'+control(planName('handoff',k),'allocate',k)+'</th>'
          + [1,0].map(i=>'<td class="'+(r.goals[i].exceeded?'shift-fail':'')+'">'+format(r.metrics[i].max)+(r.goals[i].exceeded?' <small>초과</small>':'')+'</td>').join('')+'</tr>';
      }).join('') + '</tbody></table></details>';
  }

  function extras() {
    return '<footer class="shift-foot"><div><span>지금 본 원리</span>'
      + control('대기열','explore','queue') + control('격리','explore','isolation') + control('Pathfinder 질문','explore','questions') + '</div>'
      + '<details><summary>처음부터 다시 하기</summary><p>이 사건의 진행을 처음으로 되돌려요. 내 지도에 남긴 기록은 그대로 있어요.</p>'
      + control('공연 예매부터 다시','reset') + '</details></footer>';
  }

  function recap() {
    const featured = new Map();
    for (const r of state.runs) featured.set(r.incident + '/' + r.key, r);
    const rows = [...featured.values()].map(r => {
      const result = replay(r.incident,r.plan,r.payments,r.payDelay);
      const inc = r.incident;
      const when = inc==='concert'?'공연 예매':'결제 '+r.payments+'건'+(r.payDelay?' · 1ms에 도착':' · 0ms에 도착');
      return '<li><span>'+when+'</span><b>'+planName(inc,r.plan)+'</b><span>'
        + labels[inc][1]+' '+duration(inc,result.metrics[1].max)+' · '+labels[inc][0]+' '+duration(inc,result.metrics[0].max)
        + '</span><span class="'+(passes(result)?'shift-ok':'shift-fail')+'">'+(passes(result)?'두 목표 충족':'목표 초과')+'</span></li>';
    });
    const found = state.trace==='sms'||state.runs.some(r=>r.incident==='concert');
    return '<section class="shift-recap"><p class="shift-desk-name">사건 복기</p><h1>내가 바꾼 처리 순서</h1>'
      + (found ? '<p>OTP‑01은 발송 자리를 얻기까지 6.590초를 기다렸어요.</p>' : '')
      + '<p>내가 운영한 조건에서 가장 늦게 끝난 요청을 비교했어요. 시간은 각 요청이 도착한 때부터 세요.</p>'
      + '<ul class="shift-recap-list">'+rows.join('')+'</ul>'
      + (hasPriority()?'<p>결제가 정산과 동시에 들어오면 연결을 나누지 않고도 두 목표를 지킬 수 있었어요. 이미 정산이 시작됐다면 결제는 자리가 빌 때까지 기다려요.</p>':'')
      + '<div class="shift-actions">' + (state.saved?'<a class="shift-primary" href="#/map" data-nav="map">내 지도에서 보기</a>'
        : control('내 지도에 남기기','save','',primary))
      + '<a href="#/case/database" data-nav="case:database">다음 사건 · 상담과 정산</a><a href="#/cases" data-nav="cases">자유 실험</a></div></section>';
  }

  function markup() {
    return '<div class="shift-app"><div class="rv-shift-links">' + phaseRail()
      + '<a class="rv-entry" href="#/review" data-nav="review">AI와 설계 검토 →</a></div>'
      + (state.scene === 'recap' ? recap() : '<div class="shift-bench">' + incidentBrief() + workbench() + '</div>'
        + (state.scene==='trace'?'':latest()?measurements(latest()):'')) + extras() + '</div>';
  }

  function paint() {
    if (!show() || state.scene === 'recap' || !$('#shift-time')) return;
    const inc=incident(), r=current(), row=currentTrace();
    state.time=Math.min(state.time,r.end);
    const t=state.time, v=r.visits.find(v=>v.row.id===row.id);
    $('#shift-clock').value=format(t);
    $('#shift-time').value=t;
    $('#shift-time').setAttribute('aria-valuetext',format(t));
    $('#shift-ticket-state').textContent=ticketStatus(row,v,t);
    $('#shift-ticket-wait').textContent=format(Math.max(0,Math.min(t,v.start)-v.enter));
    const reply=$('#shift-customer-reply');
    if(reply) reply.hidden=!(inc==='concert'&&state.scene==='concert'&&latest()&&passes(r)&&t>=r.first.end);
    stage ??= attachStage($('#shift-stage'),paint);
    stage?.paint(inc,r,t,row,state.scene);
  }
  function redraw(selector) {
    closeStage();
    main.innerHTML = markup();
    paint();
    if (selector) $(selector)?.focus({preventScroll:true});
  }
  function seek(time) {
    state.time = Math.min(Math.max(0,Math.round(time)),maxTime());
    paint();
  }
  function play() {
    if (running) { stop(); return; }
    const end = current().end;
    if (state.time >= end) state.time = 0;
    const start = performance.now(), from = state.time;
    const button = $('[data-shift="play"]');
    button.textContent = 'Ⅱ 멈춤';
    running = true;
    let last = 0;
    function animate(now) {
      if (!show() || !running) return stop();
      const next = Math.min(end,from+(now-start)*(incident()==='concert'?3:.45));
      if (now-last>=55 || next>=end) { seek(next); last=now; }
      if (next<end) frame=requestAnimationFrame(animate);
      else stop();
    }
    frame=requestAnimationFrame(animate);
  }

  function toPhase(target) {
    const old = state.scene;
    forecastPrompt=false;
    if (old!=='recap') {
      state.positions ??= {};
      state.positions[incident()]={time:state.time,request:state.request};
    }
    if (target === 'concert') {
      if (old === 'trace' || old === 'concert') return;
      state.scene = state.runs.some(r => r.incident === 'concert') || state.trace==='sms' ? 'concert' : 'trace';
      state.time = replay('concert','A').first.visits.at(-1).enter;
    } else if (target === 'handoff') {
      state.scene = target;
      state.time = 0;
    } else if (target === 'recap') {
      state.scene = target;
    }
    if (target!=='recap') {
      state.proof=null;
      const saved=state.positions?.[incident()];
      if(saved) Object.assign(state,saved);
      else state.request=trackedRequest;
    }
    openDetails = false;
    save();
    redraw();
    main.querySelector('h1').setAttribute('tabindex','-1');
    main.querySelector('h1').focus({preventScroll:true});
    window.scrollTo(0,0);
  }
  function run() {
    const r = current();
    const inc = incident();
    if (inc === 'handoff' && !state.forecast) {
      forecastPrompt=true;
      redraw('[data-shift="forecast"]');
      return;
    }
    const run = {incident:inc,plan:plan(),payments:state.payments,payDelay:state.payDelay,forecast:state.forecast,
      key:conditionKey(plan(),state.payments,state.payDelay)};
    state.runs = [...state.runs.filter(x=>x.incident!==run.incident||x.key!==run.key),run];
    state.saved = false;
    state.proof=null;
    const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
    state.time=reduceMotion?(inc==='concert'?r.first.visits.at(-1).enter:state.payDelay):0;
    save();
    redraw('[data-shift="run"]');
    if (!reduceMotion) play();
    $('.shift-compact-result')?.scrollIntoView({block:'nearest'});
  }

  function saveMap() {
    let concertAttempt = null;
    const last = state.runs.filter(r=>r.incident==='concert').at(-1);
    for (const run of state.runs) {
      const r = replay(run.incident,run.plan,run.payments,run.payDelay);
      const context = {...base(run.incident),p:r.p,side:r.side,request:trackedRequest,time:r.first.visits.at(-1).enter,
        checked:true, choice:r.side,view:'trace',topics:['queue','isolation']};
      const notes = planName(run.incident,run.plan)+' · '+labels[run.incident][1]+' 최장 '+duration(run.incident,r.metrics[1].max)
        +' · '+labels[run.incident][0]+' 최장 '+duration(run.incident,r.metrics[0].max)+' · '+(passes(r)?'두 목표 충족':'목표 초과');
      const identity = {caseId:context.caseId,p:context.p,side:context.side,notes};
      if (run.savedRecord && JSON.stringify(run.savedRecord.identity)===JSON.stringify(identity)) {
        if (run===last) concertAttempt={id:run.savedRecord.id,context};
        continue;
      }
      if (run.incident==='handoff' && concertAttempt) {
        state.transfer ??= record('transfer',{id:'queue',origin:publicState(concertAttempt.context),target:'handoff',attempt:concertAttempt.id}).id;
        context.from=state.transfer;
      }
      const decision=record('decision',{...context,notes});
      run.savedRecord={identity,id:decision.id};
      if (run===last) concertAttempt={id:decision.id,context};
      save();
    }
    state.saved=true;
    save();
    redraw('[data-nav="map"].shift-primary');
    notify('이번 실험에서 한 선택을 내 지도에 남겼어요.');
  }

  function changeConditions(key, value) {
    state[key]=value;
    state.proof=null;
    forecastPrompt=false;
    state.forecast=latest()?.forecast??'';
    state.time=incident()==='concert'?replay('concert','A').first.visits.at(-1).enter:0;
    if (!current().rows.some(r=>r.id===state.request)) state.request=trackedRequest;
    openDetails=false;
  }

  main.addEventListener('input', e => {
    if (!show() || e.target.id!=='shift-time') return;
    stop();
    seek(Number(e.target.value));
    save();
  });
  main.addEventListener('click', e => {
    const button = e.target.closest('[data-shift]');
    if (!show() || !button) return;
    const {shift:action,value} = button.dataset;
    if (action==='play') { play(); return; }
    stop();
    const r = current();
    switch (action) {
      case 'inspect':
        state.trace=value;
        seek(r.first.visits.find(v=>v.node===value).enter);
        break;
      case 'step': {
        const next = +value>0 ? r.points.find(t=>t>state.time) : r.points.findLast(t=>t<state.time);
        seek(next??state.time);
        save();
        return;
      }
      case 'jump':
      case 'settle':
        seek(action==='jump'?+value:r.end);
        save();
        return;
      case 'tune':
        state.scene='concert';
        carryFocus='.shift-decide h2';
        break;
      case 'inspect-ticket':
        state.proof=null;
        state.request=value;
        if(state.scene==='trace') {
          state.trace='sms';
          carryFocus='[data-shift="tune"]';
        } else carryFocus='.shift-slip[data-value="'+value+'"]';
        break;
      case 'policy':
        changeConditions('concert',value);
        break;
      case 'allocate':
        if (+value!==4) state.payDelay=0;
        changeConditions('allocation',+value);
        break;
      case 'forecast':
        forecastPrompt=false;
        state.forecast=value;
        break;
      case 'ledger':
        openDetails=!openDetails;
        break;
      case 'count':
        state.payDelay=0;
        if (state.payments===7 && state.allocation===4) state.allocation=2;
        changeConditions('payments',state.payments===6?7:6);
        break;
      case 'delay':
        changeConditions('payDelay',state.payDelay===1?0:1);
        break;
      case 'request': {
        const ledgerScroll=$('.shift-ledger')?.scrollTop;
        const v=r.visits.find(entry=>entry.row.id===value);
        if(!v) return;
        const deadline=v.row.at+r.goals[v.row.flow].limit;
        state.request=value;
        state.proof=value;
        state.time=v.row.end>deadline?deadline:v.enter;
        save();
        redraw('#shift-proof');
        if(ledgerScroll!==undefined) $('.shift-ledger').scrollTop=ledgerScroll;
        $('#shift-proof').scrollIntoView({block:'center'});
        return;
      }
      case 'phase': toPhase(value); return;
      case 'run': run(); return;
      case 'save':
        try { saveMap(); } catch(err) { notify(err.message); }
        return;
      case 'explore': explore(value, context()); return;
      case 'reset':
        state=structuredClone(initialShift);
        openDetails=false;
        window.scrollTo(0,0);
        carryFocus='[data-shift="inspect"]';
        break;
      default: return;
    }
    save();
    redraw(carryFocus??'[data-shift="'+action+'"][data-value="'+value+'"]');
    if(action==='inspect'||action==='inspect-ticket'&&state.scene==='trace') $('.shift-finding')?.scrollIntoView({block:'nearest'});
    if(action==='tune')$('.shift-selection')?.scrollIntoView({block:'center'});
    carryFocus=null;
  });
  return {
    markup, paint, stop, closeStage,
    resumeText: () => state.scene === 'trace' ? '공연 예매 작업대로' : state.scene==='concert'?'공연 예매 이어서':state.scene==='handoff'?'자정 결제 이어서':'사건 복기로',
  };
}
