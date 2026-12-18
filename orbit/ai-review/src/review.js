import sample from './review-example.json';
import gemini from './review-gemini.json';
import {incidents, plans, reasons, minOffset, maxOffset, validOffset, validPlan, validAdvice, validPrediction, validForecasts,
  planName, experiment, boundary, ranges, coverage, resultKind, requestName, decodeProposal, makePrompt, validReview} from './review-model.js';

const key='orbit.review.draft.1';
const sources={live:'Apple 온디바이스 모델 응답',example:'저장된 예시 · Apple 온디바이스 모델',
  gemini:'저장된 예시 · Gemini 4 Neon Medium',paste:'붙여 넣은 응답 · 출처 미확인'};
const exposure={before:'AI를 보기 전에 선택',after:'AI를 먼저 본 뒤 선택',unseen:'AI 응답 열람 없이 선택'};
const kinds=['두 목표 충족','결제 목표 초과','정산 목표 초과','두 목표 초과'];
const colors=['#368077','#bd714b','#795386','#993f47'];
const esc=value=>String(value??'').replace(/[&<>"']/g,t=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[t]));
const ms=value=>value+'ms';
const option=(value,label,chosen)=>`<option value="${esc(value)}"${value===chosen?' selected':''}>${esc(label)}</option>`;
const arrival=value=>value===0?'동시 도착':value<0?'결제가 '+ms(-value)+' 먼저':'결제가 '+ms(value)+' 뒤에 도착';
const coverageText=result=>'정수 시차 '+result.total+'개 중 '+result.passed+'개에서 두 목표 충족';
const btn=(id,label,primary=false,attrs='')=>`<button type="button" data-review="${id}"${primary?' class="rv-primary"':''} ${attrs}>${label}</button>`;
const choices=id=>Object.entries(plans).filter(([plan])=>!plan.startsWith('hold')).map(([plan,label])=>option(plan,label,id)).join('')
  +option('hold1','공유 · 정산 진입 보류',id.startsWith('hold')?'hold1':id);
const fresh=id=>({offset:incidents[id].initialOffset,mine:id==='midnight'?'shared':'priority',forecasts:[],reason:'',
  ran:false,proposal:null,applied:null,seen:false,first:null,focus:null,evidence:null,saved:null});
const predictionsFor=s=>validForecasts(s.forecasts)?s.forecasts
  :validPrediction(s.prediction)&&s.prediction!==null?[{offset:s.offset,mine:s.mine,value:s.prediction}]:[];
const predictionFor=s=>predictionsFor(s).find(entry=>entry.offset===s.offset&&entry.mine===s.mine)?.value??null;

function readDraft(id) {
  try {
    const saved=JSON.parse(localStorage.getItem(key))?.[id];
    if (saved && validOffset(saved.offset) && validPlan(saved.mine))
      return {...fresh(id),...saved,forecasts:predictionsFor(saved),proposal:validAdvice(saved.proposal)?saved.proposal:null,applied:validAdvice(saved.applied)?saved.applied:null};
  } catch { /* Start from the incident inputs. */ }
  return fresh(id);
}

export function reviewMap(log) {
  const events=log.filter(event=>event.kind==='review'&&validReview(event.data)).reverse();
  if (!events.length) return '';
  return `<section class="rv-map"><h2>AI 설계 검토</h2><ul class="journal">${events.map(({id,data})=>{
    const trial=experiment(data.scenario,data.offset,data.mine);
    const timeOf=(row)=>requestName(row.id)+' '+ms(row.end-row.at);
    const late=trial.measures.flatMap(group=>group.late);
    const trace=data.trace && experiment(data.scenario,data.offset,data.trace.side==='mine'?data.mine:data.advice.proposal.plan)
      .rows.find(row=>row.id===data.trace.id);
    return `<li data-journal-record="${id}"><h3>${incidents[data.scenario].title} · ${planName(data.mine)}</h3>
      <p>${exposure[data.exposure]} · ${reasons[data.reason]}</p>
      <p>${arrival(data.offset)} · 결제 ${ms(trial.measures[1].max)} / 정산 ${ms(trial.measures[0].max)} · ${kinds[resultKind(trial)]}</p>
      ${data.scenario==='closing'?'<p>'+coverageText(coverage(data.scenario,data.mine))+(data.first?' · 첫 선택은 '+coverage(data.scenario,data.first.mine).passed+'개':'')+'</p>':''}
      ${data.first?.prediction!=null?'<p>첫 선택의 예상 · 결제 '+ms(data.first.prediction)+' · '+arrival(data.first.offset)+'</p>':''}
      <p>${data.first?'첫 선택 '+planName(data.first.mine)+' · ':''}${data.advice?'AI 제안 '+planName(data.advice.proposal.plan):'AI 제안 없이 저장'}</p>
      ${late.length?'<p>내 설계에서 목표를 넘긴 요청 · '+late.map(timeOf).join(', ')+'</p>':''}
      ${trace?'<p>추적 요청 · '+(data.trace.side==='mine'?'내 설계':'AI 제안')+' · '+timeOf(trace)+' · 재생 위치 '+ms(data.trace.time)+'</p>':''}
      <div class="rv-links"><a href="#/review/${id}" data-nav="review:${id}">기록 복원 →</a>
      <a href="#/principle/queue" data-nav="principle:queue">대기열 원리</a></div></li>`;
  }).join('')}</ul></section>`;
}

export function createReview(main,{records,record,notify}) {
  const drafts=Object.fromEntries(Object.keys(incidents).map(id=>[id,readDraft(id)]));
  let scenario='midnight', restoredId='', restored=null, pending=null, pendingKind='', model=null;
  let status='', offline=false, paste='', stress=false, findHolds=false, time=0, frame=0, scan=null;
  const $=selector=>main.querySelector(selector);
  const state=()=>restored??drafts[scenario];
  const show=()=>main.dataset.page==='review';
  const incident=()=>incidents[scenario];
  const against=()=>state().applied?.proposal.plan??state().mine;
  const trial=(side='mine')=>experiment(scenario,state().offset,side==='advice'?against():state().mine);
  const activeSide=()=>state().focus?.side??(state().applied?'advice':'mine');
  const activePlan=()=>activeSide()==='advice'?against():state().mine;
  const query=challenge=>({scenario,offset:state().offset,mine:state().mine,
    evidence:challenge?state().evidence:null,previous:challenge?activePlan():null});
  function save() {
    try {localStorage.setItem(key,JSON.stringify(drafts));}
    catch { /* The current tab remains usable. */ }
  }
  function stop() {cancelAnimationFrame(frame);frame=0;}
  function cancel() {
    if (pending) {pending.abort();status='';}
    pending=null;pendingKind='';stop();
  }
  function open(id) {
    if (restoredId===id) return;
    restoredId=id;restored=null;status='';offline=false;paste='';stress=false;findHolds=false;time=0;cancel();
    if (!id || id==='closing' || id==='midnight') {scenario=id||'midnight';time=drafts[scenario].clock??0;}
    else {
      const event=records().find(row=>row.id===id&&row.kind==='review'&&validReview(row.data));
      if (!event) {status='이 브라우저에서 그 검토 기록을 찾지 못했어요.';return;}
      const data=event.data;
      scenario=data.scenario;
      const focus=Object.hasOwn(data,'trace')?data.trace:data.evidence?{id:data.evidence,side:'mine',time:0}:null;
      restored={...fresh(scenario),...data,forecasts:predictionsFor(data),ran:true,proposal:data.offer??data.advice,applied:data.compared?data.advice:null,
        seen:data.exposure!=='unseen'||Boolean(data.advice),saved:id,focus,evidence:focus?.id??null};
      time=focus?.time??0;
    }
  }
  function redraw(focus,reveal=false) {
    if (!show()) return;
    main.innerHTML=markup();
    const target=focus&&$(focus);
    target?.focus?.({preventScroll:true});
    if (reveal) target?.scrollIntoView?.({block:'start'});
    paint();
  }
  function revealTrace(focus,exactAnchor) {
    const scroll=window.scrollY;
    redraw(focus);
    window.scrollTo(0,scroll);
    const top=$(exactAnchor??'.rv-connections');
    const end=$('.rv-request > span')??$('#rv-trace-title');
    if (!top || !end) return;
    const upper=top.getBoundingClientRect().top;
    const lower=end.getBoundingClientRect().bottom;
    const room=innerHeight-88;
    const shift=lower-upper>room ? upper-64 : (upper<64?upper-64:Math.max(0,lower-innerHeight+22));
    if (Math.abs(shift)>1) window.scrollBy(0,shift);
  }
  function change(action,{keepRequest=false}={}) {
    if (restored) {drafts[scenario]={...restored};restored=null;}
    if (!keepRequest) {cancel();status='';}
    state().saved=null;
    action(state());save();
  }
  function propose(proposal,source,offset,context) {
    change(s=>{s.proposal={proposal,source,offset,...(context?{context}:{})};s.seen=true;},{keepRequest:true});
  }
  async function ask(challenge,focus) {
    if (pending || !model?.available || challenge&&!state().evidence) return;
    stop();
    const controller=new AbortController();
    const context=query(challenge);
    pending=controller;
    pendingKind=challenge?'challenge':'proposal';
    status=challenge?'선택한 요청을 다시 검토하고 있어요.':'설계 제안을 만들고 있어요.';
    redraw(challenge?'[data-review="cancel-challenge"]':'[data-review="cancel"]');
    try {
      const response=await fetch('/api/review',{method:'POST',headers:{'content-type':'application/json','x-orbit-session':model.token},
        body:JSON.stringify(context),signal:controller.signal});
      const body=await response.json();
      if (pending!==controller || !show()) return;
      if (!response.ok) throw Error(body.error);
      propose(decodeProposal(JSON.stringify(body.proposal)),'live',context.offset,context);
      pending=null;pendingKind='';status=challenge?'고른 요청을 검토한 AI 답변이 도착했어요.':'AI 제안이 도착했어요.';
      redraw('#rv-advice-title',true);
    } catch (error) {
      if (pending!==controller) return;
      const messages={busy:'모델이 앞선 요청을 처리 중이에요. 잠시 뒤 다시 눌러 주세요.',
        format:'모델 응답의 형식을 맞추지 못했어요. 다시 요청하거나 저장된 예시를 열어 보세요.',
        timeout:'35초 안에 응답을 받지 못했어요. 다시 요청하거나 저장된 예시를 열어 보세요.',
        unavailable:'온디바이스 모델이 응답하지 않았어요. 저장된 예시나 붙여 넣기로 계속할 수 있어요.'};
      status=messages[error.message]??'모델 연결을 확인할 수 없어요. 저장된 예시나 붙여 넣기를 열어 보세요.';
      pending=null;pendingKind='';redraw(focus);
    }
  }
  const modelText=()=>model===null?'온디바이스 모델 확인 중':model.available
    ?'Apple 온디바이스 모델 · 선택한 실험값만 이 Mac에서 처리'
    :'온디바이스 모델에 연결할 수 없어요. 저장된 예시와 붙여 넣기를 쓸 수 있어요.';
  async function connect() {
    if (location.protocol==='file:'||location.hostname!=='127.0.0.1') {model={available:false};return;}
    try {
      const response=await fetch('/api/review/status');
      if (!response.ok) throw Error();
      model=await response.json();
    } catch {model={available:false};}
    if (!show()) return;
    const label=$('#rv-model');
    if (label) label.textContent=modelText();
    for (const button of main.querySelectorAll('[data-review="ask"],[data-review="challenge"]'))
      button.disabled=!model.available||button.dataset.review==='challenge'&&!state().evidence;
  }

  function brief() {
    return `<section class="rv-brief" aria-labelledby="rv-title"><div class="rv-story">
      <p class="rv-kicker">${incident().title} · 결제 DB</p>
      <h1 id="rv-title">${scenario==='midnight'?'결제부터 받으면<br>정산도 제때 끝날까?':'정산이 더 몰리는 날,<br>연결을 어떻게 나눌까?'}</h1>
      <p>연결 4개를 함께 써요. 시작한 작업은 중간에 끊을 수 없어요.</p>
      ${scenario==='closing'?'<p>결제가 정산과 동시에 올 수도, 500ms 늦게 올 수도 있어요. 시차를 미리 모를 때도 두 목표를 지킬 운영안을 고르세요.</p>':''}</div>
      <div class="rv-ticket"><div class="rv-print" aria-hidden="true"></div><dl>
        <div><dt>결제 ${incident().payments}건</dt><dd>건당 100ms · 목표 300ms</dd></div>
        <div><dt>정산 ${incident().batches}건</dt><dd>건당 ${ms(incident().batchMs)} · 목표 1,000ms</dd></div>
        <div><dt>현재 DB 운영안</dt><dd>공유 · 먼저 온 순서. 동시면 정산부터.</dd></div>
      </dl></div><div class="rv-call"><div class="rv-actions">
        ${pending?btn('cancel','AI 요청 취소',true):btn('ask','AI에게 설계 제안 받기',true,model?.available?'':'disabled')}
        ${btn('run',state().ran?'내 설계 결과 보기':'내 설계 실행')}
        ${scenario==='midnight'&&state().offset===0?btn('example','저장된 AI 예시'):''}
        ${btn('offline',offline?'붙여 넣기 닫기':'다른 AI 응답 붙여 넣기',false,'aria-expanded="'+offline+'"')}
      </div><p id="rv-model">${modelText()}</p></div>
    </section>`;
  }
  function advice() {
    const current=state().proposal;
    if (!current) return '';
    const {proposal,source,offset}=current;
    const applied=JSON.stringify(current)===JSON.stringify(state().applied);
    return `<section class="rv-advice" aria-labelledby="rv-advice-title">
      <div class="rv-title"><div><p class="rv-kicker">${sources[source]}</p>
      <h2 id="rv-advice-title" tabindex="-1">${planName(proposal.plan)}</h2></div><span>${arrival(offset)} 조건</span></div>
      <dl><div><dt>AI가 든 이유</dt><dd>${esc(proposal.reason)}</dd></div>
      <div><dt>AI가 세운 가정</dt><dd>${esc(proposal.assumption)}</dd></div>
      <div><dt>AI가 예상한 최장 시간</dt><dd>결제 ${ms(proposal.paymentMs)} · 정산 ${ms(proposal.batchMs)}</dd></div>
      <div><dt>AI가 제안한 확인 질문</dt><dd>${esc(proposal.question)}</dd></div></dl>
      ${current.context?.evidence?'<p>반론에 보낸 근거 · '+planName(current.context.previous)+' · '+requestName(current.context.evidence)+'</p>':''}
      <p class="rv-goals">실험 목표 · 결제 300ms · 정산 1,000ms</p>
      <div class="rv-actions">${applied?'<span>비교에 반영했어요.</span>':btn('apply','같은 입력으로 이 제안 비교',true)}
      ${btn('adopt','내 설계로 가져오기')}
      ${scenario==='midnight'&&state().offset===0&&['example','gemini'].includes(source)?btn('other-example','저장된 다른 제안 보기'):''}</div>
    </section>`;
  }
function stressPanel() {
    if (!stress) return '<details class="rv-stress" id="rv-stress"><summary>어디까지 버틸까?</summary></details>';
    const plan=activePlan(), here=Math.max(0,state().offset);
    if (scan?.scenario!==scenario || scan.plan!==plan) {
      scan={scenario,plan,bands:ranges(500,offset=>resultKind(experiment(scenario,offset,plan)))};
    }
    const gradient=scan.bands.map(({start,end,kind})=>colors[kind]+' '+(start/501*100)+'% '+((end+1)/501*100)+'%').join(',');
    const passing=findHolds?ranges(500,hold=>resultKind(experiment(scenario,here,'hold'+hold))===0).filter(({kind})=>kind):[];
    const spans=passing.map(({start,end})=>start===end?ms(start):start+'~'+ms(end));
    return `<details class="rv-stress" id="rv-stress" open><summary>어디까지 버틸까?</summary>
      <p>${planName(plan)} · 결제가 늦게 오는 0~500ms를 1ms씩 모두 계산했어요.</p>
      <label for="rv-scan">열어 볼 시차 · ${ms(here)}</label>
      <input id="rv-scan" type="range" min="0" max="500" value="${here}" style="--rv-bands:linear-gradient(to right,${gradient})">
      <p>${kinds[resultKind(experiment(scenario,here,plan))]}</p>
      <ul class="rv-legend">${kinds.map((label,index)=>'<li><i style="background:'+colors[index]+'"></i>'+label+'</li>').join('')}</ul>
      ${btn('find-holds','지금 시차에 맞는 정산 보류 찾기')}
      ${findHolds?'<p>공유·결제 우선으로 정산 보류 0~500ms를 검사했어요. '+(spans.length?'두 목표를 지키는 보류 시간은 '+spans.join(', ')+'예요.':'이 범위에는 두 목표를 함께 지키는 보류 시간이 없어요.')+'</p>':''}
      ${passing.length&&state().offset>=0?btn('apply-min','내 설계에 정산 '+ms(passing[0].start)+' 보류 적용',true,'data-hold="'+passing[0].start+'"'):''}
    </details>`;
  }
  function measures(label,run) {
    return `<tr><th scope="row">${label}</th>${[1,0].map(flow=>{
      const {max,late}=run.measures[flow];
      return `<td><strong>${ms(max)}</strong><small class="${late.length?'rv-late':''}">${late.length?'목표 초과 '+late.length+'건':'목표 안'}</small></td>`;
    }).join('')}</tr>`;
  }
  function comparison() {
    if (!state().ran) return '';
    const mine=trial();
    const advice=state().applied;
    const other=advice?trial('advice'):experiment(scenario,state().offset,'shared');
    const changed=advice&&advice.offset!==state().offset;
    const claimed=changed?experiment(scenario,advice.offset,advice.proposal.plan):other;
    const across=scenario==='closing'?coverage(scenario,state().mine):null;
    function claim(label,prediction,actual) {
      if (prediction===null) return '';
      const delta=actual-prediction;
      return `<p>${label} ${ms(prediction)} 예상 → 계산 ${ms(actual)}${delta?' · '+ms(Math.abs(delta))+(delta>0?' 더 걸림':' 덜 걸림'):' · 예상과 같음'}</p>`;
    }
    return `<div id="rv-result" tabindex="-1"><table class="rv-measures">
      <caption>현재 시차 한 번 · 도착부터 완료까지 최장 시간</caption>
      <thead><tr><th scope="col">운영안</th><th scope="col">결제 · 300ms</th><th scope="col">정산 · 1,000ms</th></tr></thead>
      <tbody>${measures(advice?'비교 중인 AI 제안 · '+planName(advice.proposal.plan):'현재 운영안',other)}${measures('내 설계 · '+planName(state().mine),mine)}</tbody>
      </table><div class="rv-delta">
        ${advice?'<p>'+sources[advice.source]+'의 운영안으로 계산했어요.</p>':''}
        ${changed?'<p>표는 지금 시차로 계산했어요. 아래는 AI에게 제안을 받을 때의 조건이에요. '+arrival(advice.offset)+'.</p>':''}
        ${advice?claim('AI 결제',advice.proposal.paymentMs,claimed.measures[1].max)+claim('AI 정산',advice.proposal.batchMs,claimed.measures[0].max):''}
        ${claim('내 결제',predictionFor(state()),mine.measures[1].max)}
      </div>${across?`<div class="rv-coverage"><b>${coverageText(across)}</b>
        <p>내 설계 · 결제가 늦게 오는 0~500ms를 1ms씩 계산했어요.</p>
        ${across.firstMiss!==null?btn('first-miss','처음 목표를 넘긴 시차 열기 · '+ms(across.firstMiss)):''}</div>`:''}
      <div class="rv-actions">${btn('boundary','1ms 차이 찾기')}${btn('late','가장 늦은 요청 보기')}${btn('edit','내 설계 바꾸기')}</div>
      ${state().boundaryNote?'<p class="rv-note" tabindex="-1">'+esc(state().boundaryNote)+'</p>':''}${connectionChart()}${tracePanel()}${stressPanel()}</div>`;
  }
  function connectionChart() {
    const side=activeSide();
    const rows=trial(side).rows;
    const horizon=Math.max(...trial().rows.map(row=>row.end),...trial('advice').rows.map(row=>row.end));
    const percent=at=>at/horizon*100+'%';
    const groups=Array.from({length:4},(_,lane)=>rows.filter(row=>row.visits[0].lane===lane).sort((a,b)=>a.visits[0].start-b.visits[0].start));
    return `<section class="rv-connections" aria-label="연결별 점유 시간표">
      <div class="rv-title"><h3>DB 연결 4개 · 점유 시간</h3>
      <div class="rv-actions">${btn('chart-mine','내 설계',false,'aria-pressed="'+(side==='mine')+'"')}
      ${state().applied?btn('chart-advice','AI 제안',false,'aria-pressed="'+(side==='advice')+'"'):''}</div></div>
      <p>결제 <i class="rv-key rv-pay"></i> · 정산 <i class="rv-key rv-batch"></i> · 칸을 누르면 그 요청을 열어요.</p>
      <div class="rv-axes"><span>0ms</span><span>${ms(Math.round(horizon/2))}</span><span>${ms(horizon)}</span></div>
      ${groups.map((group,lane)=>`<div class="rv-lane"><b aria-label="연결 ${lane+1}">${lane+1}</b><div class="rv-line">
      ${group.map(row=>{
        const visit=row.visits[0], selected=row.id===state().focus?.id;
        const title=requestName(row.id)+' · 연결 '+(lane+1)+' · '+ms(visit.start)+'~'+ms(visit.end);
        return `<button type="button" class="rv-segment ${row.flow?'rv-pay':'rv-batch'}" aria-pressed="${selected}"
          aria-label="${title}" title="${title}" data-review="chart-row" data-request="${row.id}"
          style="left:${percent(visit.start)};width:${percent(visit.end-visit.start)}">${row.flow?'결':'정'}${Number(row.id.slice(3))}</button>`;
      }).join('')}</div></div>`).join('')}
    </section>`;
  }
  const reasonPicker=()=>`<label for="rv-reason">판단 근거<select id="rv-reason">
    ${option('','근거를 골라 주세요',state().reason)}${Object.entries(reasons).map(([id,label])=>option(id,label,state().reason)).join('')}</select></label>`;
  function work() {
    const s=state();
    const guess=predictionFor(s);
    const previous=predictionsFor(s).filter(entry=>entry.offset!==s.offset||entry.mine!==s.mine);
    return `<section class="rv-work" aria-labelledby="rv-work-title">
      <div class="rv-title"><h2 id="rv-work-title" tabindex="-1">같은 요청, 다른 운영안</h2><span>Orbit 계산</span></div>
      <div class="rv-controls">
        <label for="rv-mine">내 설계<select id="rv-mine">${choices(s.mine)}</select></label>
        <label for="rv-offset">결제 도착 시차 (ms)<input id="rv-offset" type="number" inputmode="numeric" min="${minOffset}" max="${maxOffset}" step="1" value="${s.offset}"></label>
        ${s.mine.startsWith('hold')?`<label for="rv-hold">정산 진입 보류 (ms)<input id="rv-hold" type="number" inputmode="numeric" min="0" max="500" step="1" value="${Number(s.mine.slice(4))}"></label>`:''}
      </div><p class="rv-arrival">${arrival(s.offset)} · 정산 ${ms(Math.max(0,-s.offset))}, 결제 ${ms(Math.max(0,s.offset))}에 도착</p>
      <div class="rv-actions rv-quick">${btn('together','동시 도착')}${btn('one','결제 1ms 늦게')}${btn('early','결제 1ms 먼저')}${s.offset>=0&&s.offset<maxOffset?btn('later','결제를 1ms 더 늦춰 보기'):''}</div>
      <details class="rv-pred" ${guess===null?'':'open'}><summary>내 결제 예상 남기기</summary>
        <label for="rv-prediction">최장 결제 시간 (ms)<input id="rv-prediction" type="number" inputmode="numeric" min="0" max="10000" step="1" value="${guess??''}"></label></details>
      ${s.ran&&previous.length?`<details class="rv-pred"><summary>다른 조건에서 남긴 예상</summary><ul>
        ${previous.map(entry=>'<li>'+planName(entry.mine)+' · '+arrival(entry.offset)+' · '+ms(entry.value)+' 예상 → 계산 '
          +ms(experiment(scenario,entry.offset,entry.mine).measures[1].max)+'</li>').join('')}</ul></details>`:''}
      ${scenario==='closing'&&!s.first?`<div class="rv-first">
        <p>이 사건에서 먼저 확인할 근거를 골라 보세요. 필요하면 언제든 AI에게 물을 수 있어요.</p>
        ${reasonPicker()}${btn('first','첫 판단 남기고 실행',true)}</div>`:(!s.ran?btn('run','내 설계 실행',true):'')}
      ${comparison()}</section>`;
  }
  function traceRow() {
    const focus=state().focus;
    return focus?trial(focus.side).rows.find(row=>row.id===focus.id):null;
  }
  function tracePanel() {
    if (!state().ran) return '';
    const side=activeSide();
    const row=traceRow(), visit=row?.visits[0];
    const labels=(which,chosen)=>trial(which).rows.map(item=>option(item.id,requestName(item.id)+' · '+ms(item.end-item.at),chosen)).join('');
    return `<section class="rv-trace" aria-labelledby="rv-trace-title">
      <h2 id="rv-trace-title" tabindex="-1">어떤 요청이 기다렸나</h2>
      <div class="rv-controls"><label for="rv-side">실험<select id="rv-side">${option('mine','내 설계',side)}
        ${state().applied?option('advice','AI 제안',side):''}</select></label>
        <label for="rv-row">요청<select id="rv-row">${option('','요청을 골라 주세요',row?'x':'')}${labels(side,row?.id)}</select></label></div>
      ${row?`<div class="rv-request"><strong>${requestName(row.id)}</strong>
        <span>도착 ${ms(row.at)} · 처리 시작 ${ms(visit.start)} · 완료 ${ms(row.end)}</span>
        <span>대기 ${ms(visit.start-row.at)} · 처리 ${ms(row.end-visit.start)}</span>
        ${visit.enter>row.at?'<span>DB 줄에 들어가기 전 '+ms(visit.enter-row.at)+' 보류</span>':''}
        ${visit.releasedBy?'<span>바로 앞에서 연결을 비운 요청 · '+requestName(visit.releasedBy)+'</span>':''}
        <div class="rv-timeline" aria-hidden="true"><i class="rv-wait"></i><i class="rv-active"></i><b></b></div>
        <label for="rv-time">재생 위치 <output id="rv-clock">${ms(time)}</output></label>
        <input id="rv-time" type="range" min="0" max="${row.end}" value="${time}">
        <div class="rv-actions">${btn('play','재생')}<span id="rv-stage"></span></div></div>`:
        '<p>요청을 고르면 도착, 대기, 처리, 완료를 시간순으로 볼 수 있어요.</p>'}
      <div class="rv-evidence"><b>${row?'AI에게 보여 줄 근거 · '+requestName(row.id):'먼저 시간표에서 요청을 골라 주세요.'}</b>
        ${pendingKind==='challenge'?btn('cancel-challenge','AI 요청 취소',true):btn('challenge','이 근거로 AI에게 다시 묻기',true,!model?.available||!state().evidence||pending?'disabled':'')}
        ${state().evidence?btn('offline-challenge','이 근거를 조건에 넣어 복사'):''}
      </div></section>`;
  }
function offlinePanel() {
    if (!offline) return '';
    return `<section class="rv-offline"><h2>다른 AI에 같은 조건 묻기</h2>
      <p>조건을 복사해 원하는 AI에 직접 보내세요. 생성한 JSON을 붙여 넣으면 여기에서 실험할 수 있어요.</p>
      <div class="rv-actions">${btn('copy','실험 조건 복사')}</div>
      <label for="rv-paste">AI 응답 JSON</label>
      <textarea id="rv-paste" rows="4" maxlength="4096">${esc(paste)}</textarea>
      ${btn('paste','제안 읽기',true)}</section>`;
  }
  function recap() {
    if (!state().ran) return '';
    const s=state();
    const mine=trial();
    const overdue=mine.measures.flatMap(group=>group.late);
    return `<section class="rv-recap"><h2>내 판단 남기기</h2>
      ${s.first?'<p>첫 선택 · '+planName(s.first.mine)+' · '+reasons[s.first.reason]
        +' · '+(s.first.seen?'AI를 본 뒤':'AI를 보기 전')+(s.first.measured?' · 계산 결과를 본 상태':' · 계산 결과를 보기 전')+'</p>':''}
      ${scenario==='closing'&&s.first?'<p>첫 선택 · '+coverageText(coverage(scenario,s.first.mine))+'</p>':''}
      ${s.first?.prediction!=null?'<p>첫 선택의 결제 예상 '+ms(s.first.prediction)+' → 그 조건의 계산 '
        +ms(experiment(scenario,s.first.offset,s.first.mine).measures[1].max)+'</p>':''}
      <p>${planName(s.mine)} · ${arrival(s.offset)} · ${kinds[resultKind(mine)]}</p>
      <p>${overdue.length?'목표를 넘긴 요청 · '+overdue.map(row=>requestName(row.id)+' '+ms(row.end-row.at)).join(', '):'모든 요청이 각자의 목표 시간 안에 끝났어요.'}</p>
      ${scenario==='closing'&&!s.first?'':reasonPicker()}
      <div class="rv-actions">${btn('save',s.saved?'내 지도에 저장됨':'내 지도에 저장',true,s.saved?'disabled':'')}
        ${scenario==='midnight'?'<a href="#/review/closing" data-nav="review:closing">다음 사건 · 마감 직전 정산 →</a>':'<a href="#/review" data-nav="review">자정 결제 다시 열기 →</a>'}
      </div></section>`;
  }
  function markup() {
    return `<div class="rv-page">
      <nav class="rv-route" aria-label="설계 검토 이동"><a href="#/first" data-nav="first">← 첫 10분 작업대</a>
      <a href="#/review" data-nav="review"${scenario==='midnight'?' aria-current="page"':''}>자정 결제</a>
      <a href="#/review/closing" data-nav="review:closing"${scenario==='closing'?' aria-current="page"':''}>마감 직전 정산</a></nav>
      ${brief()}<p class="rv-status" role="status">${esc(status)}</p>
      ${advice()}${offlinePanel()}${work()}${recap()}
      <nav class="rv-links" aria-label="관련 자료"><a href="#/case/handoff" data-nav="case:handoff">자정 결제 사건 자료</a>
      <a href="#/principle/queue" data-nav="principle:queue">대기열 원리</a>
      <a href="#/principle/isolation" data-nav="principle:isolation">자원 분리 원리</a>
      <a href="#/questions" data-nav="questions">관련 질문</a>
      <a href="#/map" data-nav="map">내 지도</a></nav>
    </div>`;
  }
  function paint() {
    const row=traceRow();
    if (!show() || !row || !$('#rv-clock')) return;
    const visit=row.visits[0], percent=value=>Math.min(100,value/row.end*100)+'%';
    time=Math.min(time,row.end);
    const bar=$('.rv-timeline');
    bar.style.setProperty('--arrive',percent(row.at));
    bar.style.setProperty('--start',percent(visit.start));
    bar.style.setProperty('--cursor',percent(time));
    $('#rv-time').value=time;
    $('#rv-time').setAttribute('aria-valuetext',ms(time));
    $('#rv-clock').value=ms(time);
    $('#rv-stage').textContent=time<row.at?'도착 전':time<visit.enter?'DB 진입 보류'
      :time<visit.start?'연결 대기':time<row.end?'처리 중':'완료';
    const play=$('[data-review="play"]');
    play.textContent=frame?'일시 정지':'재생';
  }
  function play() {
    if (frame) {stop();saveClock();paint();return;}
    const row=traceRow();
    if (!row) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      time=[row.at,row.visits[0].enter,row.visits[0].start,row.end].find(at=>at>time)??0;
      saveClock();
      paint();return;
    }
    if (time>=row.end) time=0;
    const from=time, start=performance.now();
    const tick=now=>{
      time=Math.min(row.end,Math.floor(from+(now-start)/3));
      frame=time<row.end?requestAnimationFrame(tick):0;
      if (!frame) saveClock();
      paint();
    };
    frame=requestAnimationFrame(tick);paint();
  }
  function saveClock() {
    if (restored) return;
    state().clock=time;
    state().saved=null;
    save();
  }
  function focusRow(s,side,id,clock=0) {
    s.focus={side,id};
    s.evidence=id;
    s.clock=time=clock;
  }
  function last(side,offset=state().offset) {
    const result=experiment(scenario,offset,side==='advice'?against():state().mine);
    const rows=result.rows.filter(row=>row.flow===1);
    return rows.reduce((worst,row)=>row.end-row.at>=worst.end-worst.at?row:worst);
  }
  function chooseOffset(offset,side=null) {
    change(s=>{
      s.offset=offset;s.boundaryNote='';s.clock=time=0;
      if (side) focusRow(s,side,last(side,offset).id);
    });
  }
  async function copyPrompt(challenge) {
    const text=makePrompt(query(challenge));
    try {
      await navigator.clipboard.writeText(text);
      status='합성 실험 조건을 복사했어요.';
      redraw('[data-review="copy"]');
    } catch {
      let field=$('#rv-conditions');
      if (!field) {
        field=document.createElement('textarea');field.id='rv-conditions';field.readOnly=true;
        field.setAttribute('aria-label','복사할 실험 조건');$('#rv-paste').before(field);
      }
      field.value=text;field.focus();field.select();
      notify('선택한 조건을 복사해 주세요.');
    }
  }
  function writeRecord() {
    const s=state();
    if (s.saved) return;
    if (!Object.hasOwn(reasons,s.reason)) {notify('판단 근거를 골라 주세요.');$('#rv-reason')?.focus();return;}
    if (scenario==='closing'&&!s.first) {notify('첫 판단을 먼저 남겨 주세요.');$('#rv-reason')?.focus();return;}
    const result=trial();
    const evidence=result.measures.flatMap(group=>group.late)[0]?.id??(s.focus?.side==='mine'?s.focus.id:null)??last('mine').id;
    const row=traceRow();
    const data={scenario,offset:s.offset,mine:s.mine,prediction:predictionFor(s),forecasts:predictionsFor(s),reason:s.reason,evidence,
      advice:s.applied??s.proposal,compared:Boolean(s.applied),first:s.first,
      trace:row?{side:activeSide(),id:row.id,time:Math.min(time,row.end)}:null,offer:s.proposal,
      exposure:s.first?(s.first.seen?'after':s.seen?'before':'unseen'):(s.seen?'after':'unseen')};
    try {
      s.saved=record('review',data).id;save();
      status='판단을 내 지도에 저장했어요.';
      redraw('.rv-recap a');
    } catch(err) {notify(err.message);}
  }
  main.addEventListener('click',event=>{
    const button=event.target.closest('[data-review]');
    if (!button || !show()) return;
    const action=button.dataset.review, selector='[data-review="'+action+'"]';
    if (action==='ask'||action==='challenge') {void ask(action==='challenge',selector);return;}
    if (action==='cancel'||action==='cancel-challenge') {cancel();status='AI 요청을 취소했어요.';redraw(action==='cancel'?'[data-review="ask"]':'[data-review="challenge"]');return;}
    if (['run','first'].includes(action)) {
      if (action==='run'&&state().ran) {redraw('#rv-result',true);return;}
      if (action==='first'&&!Object.hasOwn(reasons,state().reason)) {notify('첫 판단의 근거를 골라 주세요.');$('#rv-reason').focus();return;}
      change(s=>{
        if (action==='first'&&!s.first) s.first={mine:s.mine,offset:s.offset,reason:s.reason,seen:s.seen,measured:s.ran,prediction:predictionFor(s)};
        s.ran=true;
      });
      redraw('#rv-result',true);return;
    }
    if (action==='example'||action==='other-example') {
      cancel();
      const useGemini=action==='other-example'&&state().proposal?.source==='example';
      propose(useGemini?gemini:sample,useGemini?'gemini':'example',0);
      status='저장된 실제 응답을 열었어요.';redraw('#rv-advice-title',true);return;
    }
    if (action==='apply'||action==='adopt') {
      change(s=>{s.applied=s.proposal;s.ran=true;s.boundaryNote='';s.evidence=null;
        if (action==='adopt') s.mine=s.proposal.proposal.plan;
        s.focus=null;
      });
      redraw('#rv-result',true);return;
    }
    if (['together','one','early','later'].includes(action)) {
      chooseOffset({together:0,one:1,early:-1,later:state().offset+1}[action]);redraw(selector);return;
    }
    if (action==='boundary') {
      const side=activeSide();
      const hit=boundary(scenario,activePlan());
      change(s=>{
        s.boundaryNote=hit?'결제 최장 '+ms(hit.beforeMs)+' → '+ms(hit.afterMs)+' · 시차 '+ms(hit.before)+'에서 '+ms(hit.after)+'로 바꿨어요.'
          :'결제가 20ms 앞서거나 늦는 범위에서는 이 설계의 최장 결제 시간이 그대로였어요.';
        if (hit) {s.offset=hit.offset;focusRow(s,side,hit.row);s.evidence=hit.row;}
      });
      revealTrace('.rv-note','.rv-note');return;
    }
    if (action==='late') {
      const side=activeSide();
      change(s=>{const row=last(side);focusRow(s,side,row.id);});
      revealTrace('#rv-trace-title');return;
    }
    if (action==='first-miss') {
      const offset=coverage(scenario,state().mine).firstMiss;
      if (offset===null) return;
      change(s=>{
        s.offset=offset;
        const result=trial();
        const late=result.measures[1].late.at(-1)??result.measures[0].late.at(-1);
        focusRow(s,'mine',late.id);
        s.boundaryNote='내 설계가 처음 목표를 넘긴 '+ms(offset)+' 시차에서 '+requestName(late.id)+' 요청을 열었어요.';
      });
      revealTrace('.rv-note','.rv-note');return;
    }
    if (action==='chart-mine'||action==='chart-advice') {
      const side=action==='chart-mine'?'mine':'advice';
      change(s=>{focusRow(s,side,s.focus?.id??last(side).id);s.boundaryNote='';});
      revealTrace(selector);return;
    }
    if (action==='chart-row') {
      change(s=>{focusRow(s,activeSide(),button.dataset.request);});
      revealTrace('#rv-trace-title');return;
    }
    if (action==='edit') {redraw('#rv-mine',true);return;}
    if (action==='apply-min') {
      const hold=Number(button.dataset.hold);
      const plan='hold'+hold;
      if (!validPlan(plan)) return;
      change(s=>{
        s.mine=plan;
        s.boundaryNote='시차 '+ms(s.offset)+'에서 정산 '+ms(hold)+' 보류를 내 설계에 적용했어요.';
        focusRow(s,'mine',last('mine').id);
      });
      redraw('#rv-result',true);return;
    }
    if (action==='play') {play();return;}
    if (action==='find-holds') {findHolds=true;redraw(selector);return;}
    if (['offline','offline-challenge'].includes(action)) {
      offline=action==='offline-challenge'||!offline;redraw(offline?'#rv-paste':selector,offline);
      if (action==='offline-challenge') void copyPrompt(true);
      return;
    }
    if (action==='copy') {void copyPrompt(false);return;}
    if (action==='paste') {
      try {const proposal=decodeProposal(paste);cancel();propose(proposal,'paste',state().offset);offline=false;paste='';status='붙여 넣은 제안을 읽었어요.';redraw('#rv-advice-title',true);}
      catch(err) {status=err.message;redraw('#rv-paste');}
      return;
    }
    if (action==='save') writeRecord();
  });
  main.addEventListener('input',event=>{
    if (!show()) return;
    if (event.target.id==='rv-paste') paste=event.target.value;
    if (event.target.id==='rv-time') {stop();time=Number(event.target.value);paint();}
  });
  main.addEventListener('change',event=>{
    if (!show()) return;
    const field=event.target, id=field.id, value=field.value;
    switch (id) {
      case 'rv-time': saveClock();return;
      case 'rv-mine': if (validPlan(value)) change(s=>{s.mine=value;s.boundaryNote='';});break;
      case 'rv-offset':
      case 'rv-scan': {
        if (!validOffset(field.valueAsNumber)) {notify('도착 시차는 −20~500ms의 정수로 입력하세요.');field.value=state().offset;return;}
        chooseOffset(field.valueAsNumber,id==='rv-scan'?activeSide():null);
        break;
      }
      case 'rv-hold': {
        const plan='hold'+field.valueAsNumber;
        if (!validPlan(plan)) {notify('보류 시간은 0~500ms의 정수로 입력하세요.');field.value=state().mine.slice(4);return;}
        change(s=>{s.mine=plan;s.boundaryNote='';});break;
      }
      case 'rv-prediction': {
        const guess=value===''?null:field.valueAsNumber;
        if (!validPrediction(guess)) {notify('예상 시간은 0~10,000ms의 정수로 입력하세요.');field.value=predictionFor(state())??'';return;}
        change(s=>{
          const other=predictionsFor(s).filter(entry=>entry.offset!==s.offset||entry.mine!==s.mine);
          s.forecasts=guess===null?other:[...other.slice(-15),{offset:s.offset,mine:s.mine,value:guess}];
        });break;
      }
      case 'rv-reason': change(s=>{s.reason=value;});break;
      case 'rv-side': change(s=>{focusRow(s,value,last(value).id);});break;
      case 'rv-row': change(s=>{const side=$('#rv-side').value;focusRow(s,side,value||null);});break;
      default:return;
    }
    redraw('#'+id);
  });
  main.addEventListener('toggle',event=>{
    if (!show()||event.target.id!=='rv-stress'||!event.target.isConnected||stress===event.target.open) return;
    stress=event.target.open;
    redraw('#rv-stress summary');
  },true);
  void connect();
  return {markup,open,cancel,paint};
}
