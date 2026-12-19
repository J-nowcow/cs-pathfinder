import {createDaily} from './daily.js';
import {hasDaily} from './daily-model.js';
import {createShift} from './shift.js';
import {createReview,reviewMap} from './review.js';
import {architecture,cacheEvidence,focusedResource,paintArchitecture,renderArchitecture} from './architecture.js';
import {cases,calculate,defaults,metric,verdict,sweep,seconds,waitTime,goal} from './model.js';
import {principles,explanations} from './principles.js';
import {junctions,starts} from './concept-map.js';
import {questions,groups as questionGroups,hasQuestion,connected,findQuestions,exactQuestions,relatedQuestions} from './pathfinder.js';
import {base,publicState,privateState,publicOK,paramOK,caseOK,topicOK,hasId,append,records,archive,mergeArchive} from './journal.js';
import {productName,mark,favicon,navSections,activeSection,labUrl,incidentDiagram} from './presentation.js';
import {createPractice,parsePractice} from './practice.js';
import readingEntries from './pathfinder-readings.json';
import { localDay, mapTime, nextLocalMidnight, recapTitle } from './local-calendar.js';
import { findReadingPoint, restoreReadingPoint } from './reading-position.js';
const localReadings=Object.fromEntries(readingEntries.map(reading=>[reading.id,reading]));

const $=(q,root=document)=>root.querySelector(q);
const $$=(q,root=document)=>[...root.querySelectorAll(q)];
const main=$('#main'), header=$('#header');
const esc=s=>String(s??'').replace(/[&<>"']/g,a=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[a]));
const pressed=(a,b)=>a===b?'true':'false';
const select=(a,b)=>a===b?' selected':'';
const href=(type,id)=>'#/'+type+(id?'/'+id:'');
const link=(label,action,extra='')=>'<button type="button" class="linebutton" data-do="'+action+'" '+extra+'>'+esc(label)+'</button>';
const button=(label,action,extra='',cls='')=>'<button type="button" class="btn '+cls+'" data-do="'+action+'" '+extra+'>'+esc(label)+'</button>';
const arrow='<span class="row-arrow" aria-hidden="true">→</span>';
const branchLink=(label,name,id,classes='',extra='')=>'<a class="branch-link '+classes+'" href="'+href(name,id)+'" '+extra+'>'+label+arrow+'</a>';
const safeRead=(storage,k)=>{try{return JSON.parse(storage.getItem(k));}catch{return null;}};
const safeSave=(storage,k,v)=>{try{storage.setItem(k,JSON.stringify(v));}catch{/* Working state remains in this tab. */}};
const historyRecords=()=>{try{return records();}catch{return [];}};
let route,state,tab='design',showBoundary=false,mapFocus='',latest=null,payload=null,calcCache='',out=null;
let playing=false,playAt=0,playFrom=0,animation,timer,archScene,noticeIncident=null;
let composingQuestion=false;
let dailySql;
let observedDay = localDay(), dayTimer;
const dailySearchKey='orbit.daily.search';
const searchState=r=>({dailyQuery:r.dailyQuery??'',dailyGroup:r.dailyGroup??'',dailyFilter:r.dailyFilter??'',
  position:r.position??0,dailyFocus:r.dailyFocus??null});
const savedSearch=()=>safeRead(localStorage,dailySearchKey)??{};
const progressRows=()=>[...daily.progress(),...(practice?.progress()??[])].sort((a,b)=>b.at-a.at);
const resumeRow=()=>progressRows().find(row=>!row.done);
const pageSize=24;
const filterBy=(id,result,side)=>result[side].find(r=>r.id===id);
const mainCase=()=>cases[state.caseId];
const withPriority=()=>state.caseId==='concert'&&(state.checked||route.priority||state.side==='C');
const activeDesigns=()=>mainCase().short.slice(0,withPriority()||state.caseId==='handoff'&&(state.side==='C'||route.paymentFirst)?3:2);
const goalsCase=()=>['concert','handoff'].includes(state.caseId);
const choices=()=>[...mainCase().designs.slice(0,state.caseId==='handoff'&&!route.paymentFirst&&state.side!=='C'?2:undefined).map((d,i)=>[String.fromCharCode(65+i),state.caseId==='handoff'&&i===1?'분리 · 결제 '+state.p.split+' / 정산 '+(4-state.p.split):d]),...(goalsCase()?[['neither','두 목표를 함께 만족하는 설계가 없음']]:[['tie','차이 없음']])];
const experimentSide=()=>out?.[state.side] ? state.side:'A';
const waiting=r=>r.visits.map(waitTime);
const labelRequest=(c,r)=>c.labels[r.flow]+' '+Number(r.id.slice(3));
const isBlind=()=>!state.checked;
const elapsed=r=>seconds(r.end-r.at);
function record(kind,data){
  try{return append(kind,data);}
  catch(err){
    if(!(err instanceof DOMException)) throw err;
    throw new Error('브라우저가 저장을 허용하지 않았어요. 다른 브라우저나 미리보기 주소에서 다시 시도하세요.');
  }
}
function parseRoute(){
  const [name,id= '',encoded]=location.hash.replace(/^#\/?/,'').split('/');
  if(practice && !location.hash && (location.protocol==='file:' || location.pathname==='/'
    || location.pathname.endsWith('/Orbit-Practice.html') || location.search)) {
    const parsed=parsePractice();
    return parsed.view==='records'?{name:'map',id:''}:parsed;
  }
  if(!location.hash&&hasDaily('01-01')) return {name:'today',id:''};
  if(!name||name==='first'||name==='shift') return {name:'first',id:''};
  if(name==='review'&&(!id||id==='closing'||id==='midnight'||hasId(id))) return {name,id};
  if(name==='today'||name==='daily-cases') return {name,id:''};
  if(name==='daily') return {name,id,dailySql:id==='02-06'&&encoded==='sql'};
  if(name==='questions'&&id&&!encoded){
    try { return {name,id:'',query:decodeURIComponent(id).slice(0,160),dailyExact:true}; }
    catch { return {name,id:''}; }
  }
  if(name==='case'&&caseOK(id)) return {name,id};
  if(name==='principle'&&topicOK(id)) return {name,id};
  if(name==='indexed'&&hasQuestion(id)) return {name,id};
  if(name==='library') return {name,id:topicOK(id)?id:''};
  if(['cases','questions','map'].includes(name)) return {name,id:''};
  if(name==='share'&&id&&id.length<1200&&!encoded){
    try {
      const s=JSON.parse(decodeURIComponent(id));
      if(publicOK(s)){payload={...base(s.caseId),...s,checked:s.side!=='A'};return {name:'case',id:s.caseId};}
    } catch { /* Invalid case links return to the starter incident. */ }
    notify('공유 링크의 조건을 읽지 못했어요.');
  }
  return {name:'case',id:'concert'};
}
function restored(r){
  const saved=history.state?.orbit===1 ? history.state : null;
  if(saved?.name===r.name&&saved.id===r.id
    && (r.name!=='daily'||Boolean(saved.dailySql)===Boolean(r.dailySql))
    && (r.name!=='practice'||saved.view===r.view&&saved.attempt===r.attempt&&saved.review===r.review&&saved.sql===r.sql&&saved.returnWhy===r.returnWhy
      &&saved.backCase===r.backCase&&saved.backAttempt===r.backAttempt&&saved.backReview===r.backReview)) return saved;
  return {orbit:1,...r,position:r.name==='daily'&&hasDaily(r.id)?daily.draft(r.id).position:0,
    ...(r.name==='daily'&&hasDaily(r.id)?{readingPoint:daily.draft(r.id).readingPoint}:{}),
    ...(r.name==='daily-cases'?savedSearch():{}),lab:r.name==='case'?payload??safeRead(sessionStorage,'orbit.paths.v1.draft.'+r.id)??base(r.id):null};
}
function replace(){
  if(route.name==='daily-cases')safeSave(localStorage,dailySearchKey,searchState(route));
  if(route.name==='case'){
    route.lab=privateState(state);
    route.tab=tab; route.showBoundary=showBoundary; route.latest=latest;
    if(!route.practice&&!route.demoReturn&&!route.topicPractice) safeSave(sessionStorage,'orbit.paths.v1.draft.'+route.id,route.lab);
  }
  history.replaceState(route,'',location.href);
}
function saveDailyPosition(here = route){
  const id=daily.incidentId(here);
  if(!id)return;
  here.position=scrollY;
  here.readingPoint=findReadingPoint(main);
  here.dailyFooter=Boolean($('#daily-next')?.open);
  here.dailyPairOpen=Boolean($('#daily-pair')?.open);
  daily.view(id,{position:here.position,readingPoint:here.readingPoint});
}
function fixToday(here){
  here.id=here.dailyPin.id;
  here.name='daily';
  here.fixedDay=here.dailyDay;
  const address=new URL(location.href);
  address.hash='/daily/'+here.id;
  history.replaceState(here,'',address);
}
function parkToday(here){
  saveDailyPosition(here);
  fixToday(here);
  main.dataset.page='daily';
  $('#daily-day-label').textContent='이어서 푸는 사건';
  const current=$('.nav [aria-current="page"]');
  if(current?.dataset.nav==='today'){
    current.removeAttribute('aria-current');
    $('.nav [data-nav="daily-cases"]').setAttribute('aria-current','page');
  }
}
function paintCalendar(){
  const now=new Date();
  for(const heading of $$('[data-recap-at]',main)){
    const title=recapTitle(Number(heading.dataset.recapAt),now);
    if(heading.textContent!==title)heading.textContent=title;
  }
  for(const stamp of $$('[data-local-at]',main)){
    const label=mapTime(Number(stamp.dataset.localAt),now);
    if(stamp.textContent!==label)stamp.textContent=label;
  }
  const notice=$('[data-today-update]',header);
  if(notice){
    notice.hidden=route.openDay===localDay(now)||route.name==='today';
    const link=notice.parentElement;
    if(notice.hidden)link.removeAttribute('aria-description');
    else link.setAttribute('aria-description','새 날짜의 추천이 있어요.');
  }
}
function watchDay(){
  const now=new Date();
  clearTimeout(dayTimer);
  dayTimer=setTimeout(watchDay,Math.min(60_000,Math.max(25,nextLocalMidnight(now)-now.getTime()+25)));
  const day=localDay(now);
  if(day===observedDay)return;
  observedDay=day;
  if(route.name==='today'&&route.dailyDay&&route.dailyDay!==day){
    if(route.dailyPin&&route.investigating)parkToday(route);
    else {
      const next={...route,dailyDay:null,dailyPin:null,dailyFocus:null,position:0,readingPoint:null,openDay:day};
      applyRoute(next);
      replace();
    }
  }
  paintCalendar();
}
function applyRoute(next,focus=false){
  dailySql?.close({restore:false});
  if(route?.name==='practice') practice?.leave();
  if(noticeIncident&&noticeIncident!==daily.incidentId(next)) hideNotice();
  review.cancel();
  shift.stop();
  stop();
  route=next;
  route.openDay??=localDay();
  if(route.name==='today'&&route.dailyDay!==localDay()&&route.dailyPin&&route.investigating)fixToday(route);
  if(route.name==='today'&&route.dailyDay!==localDay()){
    void daily.today().then(({day,pin})=>{
      if(route!==next)return;
      if(day!==localDay()){applyRoute(next,focus);return;}
      next.dailyDay=day;next.dailyPin=pin;next.openDay=day;
      if(pin){
        const saved=daily.draft(pin.id);
        next.position=saved.position;
        next.readingPoint=saved.readingPoint;
      }
      applyRoute(next,focus);
      replace();
    });
    return;
  }
  if(route.name==='case'){
    state=structuredClone({...base(route.id),...route.lab});
    tab=route.tab??'design'; showBoundary=route.showBoundary??false; latest=route.latest??null;
    if(route.id==='handoff'&&state.side==='C')route.paymentFirst=true;
  }
  render();
  if(route.dailyFooter&&$('#daily-next')) $('#daily-next').open=true;
  if(route.dailyPairOpen&&$('#daily-pair')) $('#daily-pair').open=true;
  if(route.name!=='practice') restoreReadingPoint(main,route.position,route.readingPoint);
  const restoredRow=route.name==='questions'&&route.focusQuestion&&focusControl('[data-indexed="'+route.focusQuestion+'"]')
    ||route.name==='map'&&route.focusRecord&&focusControl(route.focusRecord);
  if(restoredRow){
    const rect=restoredRow.getBoundingClientRect();
    if(rect.top<0||rect.bottom>innerHeight)restoredRow.scrollIntoView({block:'nearest'});
  }
  if((focus||daily.incidentId(route))&&!restoredRow){
    const priorId=daily.incidentId(route) && daily.draft(daily.incidentId(route)).focus;
    const savedFocus=priorId && /^[a-z0-9-]+$/.test(priorId) ? '#'+priorId : null;
    if(route.dailyFocus||savedFocus)focusControl(route.dailyFocus||savedFocus);
    else if(route.name!=='practice')main.focus({preventScroll:true});
  }
  if(route.dailySql&&practice){
    const current=route;
    dailySql??=globalThis.OrbitOrderSql.createOrderSqlLab();
    dailySql.open({fromDaily:true,entry:current.id,...(current.dailySqlOpened?{}:{condition:0,page:0}),onClose(){
      if(route!==current)return;
      if(current.sqlFromLink)history.back();
      else {
        current.dailySql=false;
        history.replaceState(current,'',href('daily',current.id));
        focusControl('#daily-order-sql');
      }
    }});
    current.dailySqlOpened=true;
    replace();
  }
  paintCalendar();
}
function go(name,id='',extra={}){
  if(route.name==='practice')practice?.pinCurrentUrl();
  route.position=window.scrollY;
  const incident=daily.incidentId(route);
  if(incident){
    saveDailyPosition();
    route.dailyFocus=extra.dailyReturn?.dailyFocus??route.dailyFocus??null;
  }
  replace();
  const next={orbit:1,name,id,position:name==='daily'&&hasDaily(id)?daily.draft(id).position:0,...(route.shiftLinked&&name!=='first'?{shiftLinked:true}:{}),...(name==='daily'&&hasDaily(id)?{readingPoint:daily.draft(id).readingPoint}:{}),...(name==='daily-cases'?savedSearch():{}),...extra};
  if(name!=='review'&&name!=='first'&&(route.name==='review'||route.reviewReturn)) {
    next.reviewReturn=route.name==='review'?{id:route.id,position:route.position}:route.reviewReturn;
  }
  if(!['today','daily','daily-cases'].includes(name)&&route.dailyReturn&&!next.dailyReturn) next.dailyReturn=route.dailyReturn;
  if(name==='case'&&!next.lab) next.lab=safeRead(sessionStorage,'orbit.paths.v1.draft.'+id)??base(id);
  history.pushState(next,'',extra.address??href(name,(next.dailyExact&&next.query?encodeURIComponent(next.query):id)+(next.dailySql?'/sql':'')));
  applyRoute(next,true);
}
function tagHeader(){
  const current=activeSection(route.name);
  const resume=practice&&resumeRow();
  const nav=navSections.filter(([name])=>practice||name!=='practice');
  header.classList.toggle('orbit-integrated',Boolean(practice));
  header.innerHTML='<div class="top"><a href="'+(practice?esc(location.pathname):href('first'))+'" class="brand">'+mark+esc(productName)+'</a>'
    +'<nav class="nav" aria-label="주 메뉴">'+nav.map(([name,label])=>'<a href="'+(name==='practice'?'?view=cases':href(name))+'"'
      +(name==='practice'?'':' data-nav="'+name+'"')+(name===current?' aria-current="page"':'')+(name==='today'?' aria-label="오늘"':'')+'>'+label
      +(name==='today'?'<small data-today-update hidden>새 추천</small>':'')+'</a>').join('')+'</nav>'
    +(resume&&route.name!=='map'?'<a class="orbit-resume" href="'+esc(resume.href)+'" title="'+esc(resume.title)+'"><b>이어서 풀기</b><span>'+esc(resume.title)+'</span></a>'
      :!practice?'<a class="lab-link" href="'+labUrl(location.protocol)+'" target="_blank" rel="noopener noreferrer">3D 실험실 <small>새 탭</small><span aria-hidden="true">↗</span></a>':'')+'</div>';
}
function result(){
  const k=JSON.stringify([state.caseId,state.p]);
  if(k!==calcCache){out=calculate(state.caseId,state.p);calcCache=k;}
  return out;
}
function getTrace(){
  return filterBy(state.request,out,experimentSide())??out.A.find(r=>r.flow===1);
}
function maxTime(){const sides=isBlind()?[experimentSide()]:activeDesigns().map((_,i)=>String.fromCharCode(65+i));return Math.max(...sides.flatMap(k=>out[k].map(r=>r.end)));}
function limitTime(t){return Math.min(maxTime(),Math.max(0,Math.round(t)));}
function chart(trace,c){
  const full=isBlind()?Math.max(...out[experimentSide()].map(r=>r.end)):maxTime();
  const step=(full<=3000?500:full<=7000?1000:full<=13000?2000:3000);
  const span=Math.ceil(full/step)*step;
  const n=span/step;
  const pos=t=>100*t/span;
  const cursor='<i class="cursor" style="left:'+pos(state.time)+'%" data-cursor="'+span+'" aria-hidden="true"></i>';
  const bands=(start,end,kind,i,title,word)=>end>start?'<button type="button" class="bar '+kind+((end-start)/span>.105?' with-label':'')+'" style="left:'+pos(start)+'%;width:'+pos(end-start)+'%" data-do="stage" data-i="'+i+'" aria-label="'+esc(title)+'" title="'+esc(title)+'"><span>'+esc(word)+'</span></button>':'';
  const relative=trace.end-trace.at;
  return '<div class="legend"><span><i class="swatch wait"></i>대기</span><span><i class="swatch"></i>처리</span><span><i class="swatch link"></i>세로선은 재생 위치</span></div>'
    +'<div class="gantt" style="--grid:'+(100/n)+'%" aria-label="요청 시간표"><div class="chartrow axis"><div class="chartlabel quiet">경과 시간</div><div class="band">'+Array.from({length:n+1},(_,i)=>'<span class="tick mono" style="left:'+(100*i/n)+'%">'+(i*step/1000)+'초</span>').join('')+'</div></div>'
    +'<div class="chartrow"><div class="chartlabel">요청 도착</div><div class="band"><i class="bar" style="left:'+pos(trace.at)+'%;width:3px;height:11px;top:13px"></i>'+cursor+'</div></div>'
    +trace.visits.map((v,i)=>{
      const w=waitTime(v), label=out.names[v.node]??v.node;
      const title=label+' · '+(w?'대기 '+seconds(w):'처리 '+seconds(v.end-v.enter));
      return '<div class="chartrow '+((state.stage??longest(trace))===i?'active':'')+'"><div class="chartlabel"><button data-do="stage" data-i="'+i+'">'+esc(label)+'</button></div><div class="band">'
        +bands(v.enter,v.start??v.end,'wait',i,title,'대기 '+seconds(w))+bands(v.start??v.end,v.end,'',i,label+' 처리 '+seconds(v.end-(v.start??v.end)),'처리 '+seconds(v.end-(v.start??v.end)))+cursor+'</div></div>';
    }).join('')+'<div class="chartrow"><div class="chartlabel">'+(trace.outcome==='done'?'응답 완료':'기한 초과')+'</div><div class="band"><i class="bar '+(trace.outcome==='done'?'':'wait')+'" style="left:'+pos(trace.end)+'%;width:4px;height:12px;top:12px"></i>'+cursor+'</div></div></div>'
    +'<div class="traceinfo"><p><strong>'+esc(labelRequest(c,trace))+'</strong> · '+seconds(trace.at)+' 도착 · '+(trace.outcome==='done'?'완료까지 ':'기한까지 ')+'<b class="mono">'+seconds(relative)+'</b></p></div>';
}
function longest(trace){
  const w=waiting(trace);
  return w.indexOf(Math.max(...w));
}
function resourceView(trace,c){
  return '<div class="resources" id="resources"></div>';
}
function paintResources(){
  const node=$('#resources');
  if(!node) return;
  const c=mainCase(), traces=out[experimentSide()], now=state.time;
  const groups=new Map();
  for(const r of traces) for(const v of r.visits){
    if(!groups.has(v.node)) groups.set(v.node,{busy:[],queued:[]});
    if(v.enter<=now && now<v.end){
      groups.get(v.node)[v.start!==null&&v.start<=now?'busy':'queued'].push(r);
    }
  }
  const group=(rows,label)=>'<div class="row"><small>'+label+' '+rows.length+'건</small>'+rows.slice(0,24).map(r=>button(labelRequest(c,r),'request','data-id="'+r.id+'" aria-pressed="'+pressed(r.id,state.request)+'"')).join('')+'</div>';
  const terminal={...(state.caseId==='concert'?{web:8,seats:8,queue:8,login:8}:state.caseId==='database'?{api:32}:{}),sms:state.side==='B'?state.p.capacity-1:state.p.capacity,otp:1,db:state.caseId==='handoff'?4:state.p.capacity-Number(state.side==='B'),lookup:1,origin:state.p.capacity,lock:1,batch:4-(state.p.split??2),pay:state.p.split??2};
  const target=getTrace();
  const wait=target.visits[state.stage??longest(target)];
  const blocker=wait?.releasedBy?traces.find(r=>r.id===wait.releasedBy):null;
  const walking=(r,kind)=>{
    const steps=[{name:'도착',time:r.at,node:'start'},...r.visits.flatMap(v=>[
      ...(waitTime(v)>0?[{name:v.start===null?out.names[v.node]??v.node:(out.names[v.node]??v.node)+' 대기',time:v.enter,node:'waiting'}]:[]),
      ...(v.start===null?[]:[{name:out.names[v.node]??v.node,time:v.start,node:'work'}]),
    ]),{name:r.outcome==='done'?'응답':'기한 초과',time:r.end,node:'finish'}];
    const active=steps.findLastIndex(s=>s.time<=now);
    return '<div class="route-track '+kind+'"><div class="route-track-title"><b>'+esc(labelRequest(c,r))+'</b><small>'+esc(r.id)+'</small></div><div class="route-stops">'
      +steps.map(({name,time,node},i)=>'<div class="route-stop '+node+(i===active?' now':i<active?' passed':'')+'"><i aria-hidden="true"></i><span>'+esc(name)+'</span><small class="mono">'+seconds(time)+'</small></div>').join('')+'</div></div>';
  };
  const rank=([id,{busy,queued}])=>id===wait?.node?1e5:queued.length*100+busy.length;
  const resources=[...groups].sort((a,b)=>rank(b)-rank(a));
  const drawResource=([id,{busy,queued}])=>{
    const count=terminal[id]??busy.length;
    const occupancy=Array.from({length:Math.max(count,busy.length)},(_,i)=>busy[i]
      ?button(labelRequest(c,busy[i]),'request','data-id="'+busy[i].id+'" aria-pressed="'+pressed(busy[i].id,state.request)+'"','running')
      :'<span class="idle">빈 자리</span>').join('')||'<small>처리 중 0건</small>';
    return '<div class="resource"><h3>'+esc(out.names[id])+'</h3><div class="live-lanes"><div>'+group(queued,'대기')+'</div><span class="live-arrow" aria-hidden="true">→</span><div class="live-occupancy" aria-label="처리 자리">'+occupancy+'</div></div></div>';
  };
  const draw=()=>'<div class="route-board" aria-label="경합하는 요청의 동선">'+walking(target,'target')+(blocker?walking(blocker,'blocker'):'')+'</div>'
    +resources.filter(r=>rank(r)>0).map(drawResource).join('')
    +(resources.some(r=>rank(r)===0)?'<details id="idle-resources"><summary>대기와 처리가 없는 곳</summary>'+resources.filter(r=>rank(r)===0).map(drawResource).join('')+'</details>':'');
  const next=draw();
  if(node.rendered!==next){
    const idleOpen=$('#idle-resources',node)?.open;
    node.innerHTML=next;node.rendered=next;
    const idle=$('#idle-resources',node);if(idle&&idleOpen)idle.open=true;
  }
}
function selectedArchitectureNode(){
  return focusedResource(archScene,getTrace(),state.time,route.archFocus);
}
function structure(c){
  archScene=architecture(state,c);
  return renderArchitecture(archScene,selectedArchitectureNode());
}
function updateStructure(){
  if(!$('.arch-pane')) return;
  paintArchitecture(main,archScene,state,mainCase(),out[experimentSide()],selectedArchitectureNode());
}
function tracePanel(trace,c){
  const requestOptions=out.rows.map(r=>'<option value="'+r.id+'"'+select(r.id,trace.id)+'>'+esc(labelRequest(c,r))+' · '+r.id+'</option>').join('');
  return '<section class="work" aria-label="요청 추적"><div class="headrow row between"><div class="row"><label for="request">추적할 요청</label><select id="request">'+requestOptions+'</select></div>'
    +'<div class="row view-switch">'+button('구조도','view','data-view="architecture" aria-pressed="'+pressed(state.view,'architecture')+'"')+button('시간표','view','data-view="trace" aria-pressed="'+pressed(state.view,'trace')+'"')+button('작업 흐름','view','data-view="flow" aria-pressed="'+pressed(state.view,'flow')+'"')+'</div></div>'
    +requestComparison(trace,c)
    +'<div class="playbar">'+button(playing?'Ⅱ 멈춤':'▶ 재생','play','id="play"')+link('처음','rewind')
    +'<input class="seek" type="range" min="0" max="'+maxTime()+'" value="'+state.time+'" id="time" aria-label="실험 시간" aria-valuetext="'+seconds(state.time)+'"><output id="clock" class="mono" for="time">'+seconds(state.time)+'</output></div>'
    +(state.view==='architecture'?structure(c):state.view==='trace'?chart(trace,c):resourceView(trace,c))
    +traceEvidence(trace,c)+(!route.demo?counterexampleControl(state.caseId):'')+'</section>';
}
function requestComparison(trace,c){
  if(isBlind())return '';
  const side=experimentSide();
  const prior=route.comparisonFrom;
  const previous=prior&&prior!==side?filterBy(trace.id,out,prior):null;
  const resultText=r=>r.outcome==='done'?elapsed(r):'<strong class="err">기한 초과</strong> ('+elapsed(r)+')';
  const same=previous&&previous.outcome==='done'&&trace.outcome==='done';
  const change=same?(trace.end-trace.at)-(previous.end-previous.at):null;
  const delta=change===null?'':change===0?'소요 시간 같음':seconds(Math.abs(change))+(change<0?' 단축':' 증가');
  return '<section class="request-comparison" aria-label="같은 요청의 설계별 결과"><div class="row"><div>'
    +'<p><b>'+esc(labelRequest(c,trace))+'</b> <small>· 도착부터 응답 또는 기한까지</small></p><p class="compare-values" role="status">'
    +(previous?'<span>'+esc(c.short[prior.charCodeAt(0)-65])+' '+resultText(previous)+'</span><span aria-hidden="true">→</span>':'')
    +'<span><b>'+esc(c.short[side.charCodeAt(0)-65])+'</b> '+resultText(trace)+'</span>'
    +(delta?'<span class="delta'+(change>0?' problem':'')+'">'+delta+'</span>':'')+'</p></div>'
    +(previous?link(c.short[prior.charCodeAt(0)-65]+' 설계로 돌아가기','comparison-return'):'')+'</div>'
    +'<div class="row compare-switch">'+optionRow(c)+link('같은 요청 비교','same-request','aria-controls="same" aria-expanded="false"')+'</div>'
    +'<div id="same" hidden class="traceinfo"></div></section>';
}
function optionRow(c){
  return '<div class="row design-switch" aria-label="타임라인에 표시할 설계">'+activeDesigns().map((name,i)=>button(name,'side','data-side="'+String.fromCharCode(65+i)+'" aria-pressed="'+pressed(state.side,String.fromCharCode(65+i))+'"')).join('')+'</div>';
}
const valField=(label,key,min,max,step)=>'<label for="'+key+'">'+esc(label)+'<input type="number" id="'+key+'" min="'+min+'" max="'+max+'" step="'+step+'" value="'+(key==='deadline'?state.p[key]/1000:state.p[key])+'"></label>';
function comparison(c){
  const sides=activeDesigns().map((_,i)=>String.fromCharCode(65+i));
  const good=verdict(out);
  const m=sides.map(k=>metric(out[k],1)), costs=sides.map(k=>metric(out[k],0));
  const columns=sides.map((k,i)=>'<div><small>'+esc(c.short[i])+'</small>'
      +'<strong class="mono '+(m[i].misses?'bad':'')+'">'+seconds(m[i].max)+'</strong>'
      +(m[i].misses?'<small class="err">기한 초과 '+m[i].misses+'건</small>':'')
      +link(m[i].max===null?'기한 초과 요청 보기':'최장 요청 보기','metric','data-side="'+k+'" data-id="'+m[i].row+'"')+'</div>').join('');
  return '<strong>'+esc(m.some(d=>d.misses)?'완료 건 중 최장 · '+c.labels[1]:c.metric)+'</strong><div class="metrics" style="--columns:'+sides.length+'">'+columns+'</div><div class="cost"><b>'+esc(costs.some(d=>d.misses)?'완료 건 중 최장 · '+c.labels[0]:c.cost)+'</b><div>'
    +costs.map((m,i)=>esc(c.short[i])+' '+seconds(m.max)+(m.misses?' (초과 '+m.misses+'건)':'')).join(' · ')+'</div></div>'
    +(state.caseId==='handoff'||withPriority()?goalMetrics(state.caseId,sides):'')+(state.caseId==='concert'&&!withPriority()?'<small>이 수치는 각 설계에서 완료한 요청의 최댓값입니다. 한 요청의 전후 차이는 왼쪽에서 비교할 수 있어요.</small>':'')
    +(state.caseId==='cache'?'<div class="cost"><b>키별 원본 읽기 / 첫 조회 대기 / 캐시 적중</b><div class="cache-totals">'+sides.map((k,i)=>{
      const sums=cacheEvidence(out[k]);
      return '<div><strong>'+esc(c.short[i])+'</strong>'+sums.map((v,j)=>'<span>'+(j?'다른 키 ':'같은 키 ')+v.originRead+'회 / '+v.joined+'건 / '+v.hit+'건</span>').join('')+'</div>';
    }).join('')+'</div></div>':'')
    +(good==='tie'?'<small>완료 최댓값과 기한 초과 건수가 같아요.</small>':'');
}
function goalMetrics(id,sides) {
  const c=cases[id];
  const values=Object.fromEntries(sides.map(k=>[k,goal(id,out[k])]));
  const targets=values.A.map(({limit},i)=>c.labels[i]+' '+seconds(limit)).join(' · ');
  return '<div class="cost"><b>모든 요청의 운영 목표</b><div>'+esc(targets)+'</div>'
    +sides.map((side,i)=>{
      const violations=values[side].map((d,j)=>d.exceeded?c.labels[j]+' 초과 '+d.exceeded+'건':'').filter(Boolean);
      return '<div><b>'+esc(c.short[i])+'</b> · '+esc(violations.length?violations.join(', '):'두 목표 충족')+'</div>';
    }).join('')+'</div>';
}
function targetStatement(){
  if(state.caseId==='concert')return '<div class="targets"><b>모든 요청의 목표</b><span>인증번호 ≤ 3초</span><span>공연 알림 ≤ 11초</span></div>';
  if(state.caseId==='handoff')return '<div class="targets"><b>모든 요청의 목표</b><span>결제 ≤ 0.300초</span><span>정산 ≤ 1.000초</span></div>';
  const criteria={
    database:'상담 기한을 넘긴 건수가 적은 설계를 예상해 보세요. 같으면 완료한 상담 중 최장 시간이 짧은 설계가 앞서요.',
    cache:'다른 상품 요청의 최장 응답 시간이 더 짧은 설계를 예상해 보세요.',
    payment:'주문 확인 요청의 최장 응답 시간이 더 짧은 설계를 예상해 보세요.',
  };
  return '<div class="targets forecast-rule"><b>예상 기준</b><span>'+esc(criteria[state.caseId])+'</span></div>';
}
function settings(c){
  return (isBlind()?targetStatement():comparison(c))+'<div class="settings">'+(isBlind()?'<p class="quiet">지금 보는 설계는 '+esc(c.designs[0])+'입니다.</p>':'')
    +'<label for="count">'+esc(c.load)+'<output for="count">'+state.p.count+c.unit+'</output></label><input id="count" aria-label="'+esc(c.load)+' 수" type="range" min="1" max="'+c.max+'" value="'+state.p.count+'">'
    +(c.minSlots===c.maxSlots?'<b>총 연결 '+c.slots+'개</b>':valField(c.capacity,'capacity',c.minSlots,c.maxSlots,c.step??1))
    +(state.caseId==='database'?valField('상담 조회 기한 (초)','deadline',.1,9,.001):'')
    +(state.caseId==='handoff'?valField('결제에 남길 자리','split',1,3,1)+valField('결제 요청','payments',1,12,1):'')
    +'<small>'+esc(c.change)+'</small>'+ (state.caseId==='handoff'&&state.p.payDelay?'<p>이 기록에서 정산은 0ms, 결제는 1ms에 도착해요.</p>':'') +'</div>'
    +(isBlind()?'<div class="settings-actions row">'+button('내 예상 적기','tab','data-tab="judgment"','primary')+link('바로 비교하기','reveal')+'</div>'
      :'<div class="analysis-actions">'+(state.caseId==='handoff'?link('모든 연결 배분 비교','allocations','aria-expanded="'+showBoundary+'"'):link('부하별 비교 열기','boundary','aria-expanded="'+showBoundary+'"'))+'</div>')
    +(state.caseId==='concert'&&!withPriority()&&!isBlind()?link('인증 우선 설계 추가','priority'):'')
    +(withPriority()?'<p class="quiet">빈 자리가 날 때마다 대기 중인 인증번호를 먼저 보내요. 시작한 알림 발송은 계속 진행합니다.</p>':'')
    +'<div class="row settings-actions">'+(isBlind()?'':link('설계 판단 기록','tab','data-tab="judgment"'))+link('모형 가정','assumptions')+'</div>';
}
function formOptions(name,value){
  return '<select id="'+name+'"><option value="">선택하세요</option>'+choices().map(([k,v])=>'<option value="'+k+'"'+select(value,k)+'>'+esc(v)+'</option>').join('')+'</select>';
}
function earlierPrediction(){
  const id=route.previousPrediction;
  if(!id||id===state.predictionRef)return '';
  const r=pullRecord(id);
  if(r?.kind!=='prediction')return '';
  return '<div class="older-prediction"><p>앞선 예상은 다른 조건에서 적었어요.</p>'+link('그 조건과 근거 다시 보기','restore','data-id="'+id+'"')+'</div>';
}
function judgment(c){
  return earlierPrediction()+targetStatement()+(state.caseId==='handoff'?'<div class="settings allocation" style="margin-bottom:10px"><p>정산 '+state.p.count+'건 × 0.500초 · 결제 '+state.p.payments+'건 × 0.100초</p>'+valField('결제에 배정할 연결','split',1,3,1)+'</div>':'')+'<div class="stack"><label for="prediction">조건을 바꾸기 전에 예측해요</label>'+formOptions('prediction',state.prediction)
    +'<label for="reason">어떤 근거로 그렇게 예상했나요?</label><textarea id="reason" maxlength="600" placeholder="어느 업무가 먼저 자리를 쓸지 생각해 보세요.">'+esc(state.reason)+'</textarea>'
    +button(isBlind()?'예상 저장 후 비교':'예상 저장','save-prediction','','primary')
    +(isBlind()?'</div>':'<div class="divider"></div><label for="choice">실험 후 내가 고른 설계</label><small>최종 선택은 예상 기준과 함께 다른 업무의 시간이나 실패 건수를 근거로 삼아도 돼요.</small>'+formOptions('choice',state.choice)
    +'<label for="notes">어떤 요청을 봤고, 어떤 측정값과 한계를 고려했나요?</label><textarea id="notes" maxlength="600" placeholder="요청 번호와 바뀐 조건을 적으면 나중에 재현하기 쉬워요.">'+esc(state.notes)+'</textarea>'
    +button('판단 기록','save-decision')+'</div>');
}
function inspector(c){
  return '<aside class="inspector" aria-label="실험 조작"><div class="tablist" aria-label="실험 패널">'+[['design','설계와 부하'],['judgment','내 판단']].map(([n,title])=>'<button data-do="tab" data-tab="'+n+'" aria-pressed="'+pressed(tab,n)+'">'+title+'</button>').join('')+'</div>'
    +(tab==='design'?settings(c):judgment(c))+'</aside>';
}
function traceEvidence(trace,c){
  const i=state.stage??longest(trace), v=trace.visits[i];
  const w=v?waitTime(v):0, prior=v?.releasedBy?out[experimentSide()].find(r=>r.id===v.releasedBy):null;
  const why=state.caseId==='payment'?'locks':state.caseId==='cache'?'coalesce':w?'queue':c.topics[0];
  const message=v?(v.start===null?'대기 '+seconds(w):w?('대기 '+seconds(w)+' · 처리 '+seconds(v.end-v.start)):'대기 없이 처리 '+seconds(v.end-v.enter)):'요청이 다음 서비스에 도달하기 전에 끝났어요.';
  const q={queue:'왜 줄이 길어졌을까?',isolation:c===cases.concert?'인증에 자리를 남겨 두면?':'업무별로 자리를 나누면?',deadline:'기한이 지나면 언제 멈출까?',locks:'잠금을 어디서 풀 수 있을까?',coalesce:'같은 일은 한 번만 할 수 있을까?'};
  return '<section class="clue" aria-label="이 요청의 조사 단서"><div class="clue-header"><span class="clue-symbol" aria-hidden="true">↳</span><div><h2>'+esc(v?(out.names[v.node]??v.node):'요청 중단')+'</h2><p class="formula">'+esc(message)+(prior?' · '+esc(labelRequest(c,prior))+(v.start===null?'의 결과를 기다림':' 다음으로 자리를 얻음'):'')+'</p></div>'
    +(prior?button(labelRequest(c,prior)+' 추적','request','data-id="'+prior.id+'"'):'')+'</div>'
    +'<div class="question-pills" aria-label="이 단서에서 더 살펴볼 질문">'+[why,...c.topics.filter(t=>t!==why)].map(t=>link(q[t],'topic','data-id="'+t+'"')).join('')
    +link('Pathfinder 질문','index-open','data-topic="'+why+'"')+link('내 질문 남기기','question-open')+'</div></section>';
}
function arrivalTable(c){
  return '<div class="scrollbox" tabindex="0" aria-label="입력 도착표"><table><thead><tr><th scope="col">입력 ID</th><th scope="col">업무</th><th scope="col">도착</th><th scope="col">절대 기한</th></tr></thead><tbody>'
    +[...out.rows].sort((a,b)=>a.at-b.at||a.flow-b.flow).map(r=>'<tr><td>'+link(r.id,'request','data-id="'+r.id+'"')+'</td><td>'+esc(c.labels[r.flow])+'</td><td class="mono">'+seconds(r.at)+'</td><td class="mono">'+seconds(r.due)+'</td></tr>').join('')+'</tbody></table></div>';
}
function boundary(c){
  if(!showBoundary) return '';
  if(state.caseId==='handoff'){
    const allocation=[0,1,2,3].map(split=>{
      const candidate=split?calculate('handoff',{...state.p,split}).B:out.A;
      const a=metric(candidate,1), b=metric(candidate,0);
      const ok=goal('handoff',candidate).every(g=>!g.exceeded);
      return '<tr><th scope="row">'+(split?'결제 '+split+' · 정산 '+(4-split):'4개 공유')+'</th><td>'+seconds(a.max)+'</td><td>'+seconds(b.max)+'</td><td>'+ (ok?'충족':'위반')+'</td><td>'+button('추적','allocation','data-value="'+split+'"')+'</td></tr>';
    });
    return '<section class="section" id="boundary"><h2>한 도착표, 네 가지 배분</h2><table><thead><tr><th>연결 배분</th><th>결제 최장</th><th>정산 최장</th><th>두 목표</th><th>재현</th></tr></thead><tbody>'+allocation.join('')+'</tbody></table></section>';
  }
  const rows=sweep(state.caseId,state.p);
  const both=state.caseId==='concert'?rows.map(({count})=>{
    const r=calculate('concert',{...state.p,count});
    return ['A','B','C'].filter(side=>goal('concert',r[side]).every(g=>!g.exceeded));
  }):[];
  const failAt=both.findIndex((pass,i)=>i>0&&!pass.length&&both[i-1].length);
  const bothText=failAt<0?'':('<div class="goal-cross"><b>세 설계 중 두 목표를 모두 충족하는지 비교</b><p>'
    +failAt+'건에는 '+both[failAt-1].map(k=>c.short[k.charCodeAt(0)-65]).join(', ')+'이 가능해요. '+(failAt+1)+'건부터 세 설계 모두 적어도 한 목표를 놓쳐요.</p><div class="row">'
    +button(failAt+'건에서 충족 확인','jump','data-count="'+failAt+'" data-witness="'+both[failAt-1][0]+'"')
    +button((failAt+1)+'건에서 위반 요청 추적','jump','data-count="'+(failAt+1)+'" data-witness="'+both[failAt-1][0]+'"')+'</div></div>');
  const crossing=rows.reduce((p,r)=>r.count>1&&rows[r.count-2].winner!==r.winner&&Math.abs(r.count-state.p.count)<Math.abs((p??Infinity)-state.p.count)?r.count:p,null);
  const pretty=w=>w==='tie'?'동률':c.short[w.charCodeAt(0)-65]??'목표 위반';
  const hypothesis=state.predictionRef?pullRecord(state.predictionRef):null;
  const counter=hypothesis?rows.find(row=>{
    const calculated=calculate(state.caseId,{...state.p,count:row.count});
    const predicted=hypothesis.data.prediction;
    if(state.caseId==='concert'){
      const passes=k=>goal('concert',calculated[k]).every(g=>!g.exceeded);
      return predicted==='neither'?['A','B','C'].some(passes):calculated[predicted]?!passes(predicted):row.winner!==predicted;
    }
    return row.winner!==predicted;
  }):null;
  const line=crossing?[crossing-1,crossing].map(n=>{
    const x=rows[n-1];return n+'건에서는 '+pretty(x.winner)+(x.A.misses||x.B.misses?' (기한 초과 우선)':' ('+seconds(x.A.max)+' / '+seconds(x.B.max)+')');
  }).join(' · '):'이 범위에서는 우세한 설계가 바뀌지 않아요.';
  return '<section class="section" id="boundary"><h2>유리한 설계가 바뀌는 조건</h2><p>'+esc(line)+'</p><p class="quiet">각 숫자는 '+esc(c.load)+' 수예요. '+esc(c.short.slice(0,2).join(' · '))+' 두 설계에서 '+esc(c.labels[1])+'만 비교해요. 기한을 넘긴 건수가 같으면 완료한 요청 중 가장 느린 값을 비교합니다.</p>'+bothText+'<div class="boundary">'
    +rows.map(r=>button(r.count+' '+pretty(r.winner),'jump','data-count="'+r.count+'" title="'+esc(c.short[0]+' '+seconds(r.A.max)+' · '+c.short[1]+' '+seconds(r.B.max))+'"','win'+r.winner+(r.count===state.p.count?' here':''))).join('')
    +'</div>'+(crossing?'<div class="row" style="margin-top:8px">'+button('직전 '+(crossing-1)+'건 추적','jump','data-count="'+(crossing-1)+'"')+button('경계 '+crossing+'건 추적','jump','data-count="'+crossing+'"')+'</div>':'')
    +(counter?'<div class="row" style="margin-top:8px">'+button('내 예상이 처음 빗나가는 '+counter.count+'건 추적','jump','data-count="'+counter.count+'" data-witness="'+esc(hypothesis.data.prediction)+'"')+'</div>':'')+'</section>';
}
function counterexampleControl(id){
  if(id==='payment')return link('잠금을 줄여 결제가 늦어진 조건 열기','counterexample','data-id="payment"');
  if(id==='cache')return link('첫 조회 대기에서 캐시 적중으로 바뀌는 조건 열기','counterexample','data-id="cache"');
  return '';
}
function witnessTrace(target,rows){
  const payment=target==='payment';
  const first=rows.find(r=>r.id===(payment?'F1-0001':'F1-0020'));
  const second=rows.find(r=>r.id===(payment?'F1-0020':'F1-0021'));
  const focus=first.visits.find(v=>v.node===(payment?'provider':'join'));
  return {first,second,focus,time:payment?focus.end:focus.enter,secondTime:payment?second.at:second.visits[0].end};
}
function counterexampleDetails(trace){
  if(!route.demo)return '';
  const payment=route.demo==='payment';
  const {first,second,focus,time}=witnessTrace(route.demo,out.B);
  const finding=payment?'승인 응답과 결제 20이 '+seconds(time)+'에 들어옵니다. 결제 20번이 먼저 줄을 섭니다. 결제 1번은 승인 결과를 쓰기 위해 잠금을 다시 기다려요.':
    '20번 요청은 캐시 확인 뒤 첫 조회를 '+seconds(waitTime(focus))+' 더 기다립니다. 21번이 캐시를 확인할 때는 이미 값이 들어 있어요.';
  return '<section class="case-witness"><h2>'+(payment?'동시에 도착한 두 작업':'캐시가 채워지는 전후')+'</h2><p>'+esc(finding)+'</p><div class="row">'
    +[first,second].map(r=>button(labelRequest(mainCase(),r),'witness-request','data-id="'+r.id+'" aria-pressed="'+pressed(trace.id,r.id)+'"')).join('')+link('← 열기 전 조건으로','witness-return')+'</div></section>';
}
function lab(){
  result();
  state.time=limitTime(state.time);
  const c=mainCase(),trace=getTrace();
  if(state.checked&&(tab==='design'||state.side!=='A'||showBoundary)) safeSave(localStorage,exposureKey(state.caseId,state.p),true);
  if(state.request!==trace.id&&state.request)notify('선택한 요청이 현재 조건에 없어요. 대신 연 요청은 '+labelRequest(c,trace)+'입니다.');
  state.request=trace.id;
  const transfer=state.from?historyRecords().find(r=>r.id===state.from):null;
  return '<div class="crumb"><a href="'+href('cases')+'" data-nav="cases">설계 실험</a><span aria-hidden="true">/</span><span>'+esc(c.area)+'</span>'+(transfer?.kind==='transfer'?'<span aria-hidden="true">/</span><span>'+esc(principles[transfer.data.id].name)+' 적용</span>':'')+(route.practice?link('← 질문으로 돌아가기','index-practice-return'):'')+(route.topicPractice?link('← 원리로 돌아가기','topic-practice-return'):'')+'</div>'
    +'<div class="intro"><h1>'+esc(c.title)+'</h1><p>'+esc(c.question)+'</p><p class="mission">'+esc(c.task)+'</p></div>'
    +counterexampleDetails(trace)+'<div class="bench" id="bench">'+tracePanel(trace,c)+inspector(c)+'</div>'+boundary(c)
    +'<section class="section"><details id="inputdetails"><summary>도착표와 모형 가정</summary><p>'+esc(c.assumptions)+'</p><p class="quiet">'+esc(c.source)+'</p>'+arrivalTable(c)+'</details>'
    +'<div class="row">'+link('이 조건만 공유하기','share')+link('조건 파일 저장','export-situation')+link('조건 파일 열기','import')+'</div></section>'+openQuestion();
}
function catalog(){
  const clues={
    concert:'공연 알림과 인증번호가 한 발송소에 모입니다.',
    database:'보고서가 DB 연결을 쓰는 동안 상담 요청이 기다립니다.',
    cache:'캐시가 만료되면 같은 키의 요청이 원본으로 몰립니다.',
    handoff:'연결 네 개를 나누는 방식에 따라 두 업무의 완료 시각이 달라집니다.',
    payment:'외부 승인을 기다리는 동안 주문 행 잠금이 유지됩니다.',
  };
  return '<div class="intro"><h1>설계 실험 5건</h1><p>같은 요청을 여러 설계로 흘려보내 차이를 비교해요.</p></div><ul class="caselist">'+Object.entries(cases).map(([id,c])=>
    '<li>'+branchLink(incidentDiagram(id)+'<span class="incident-copy"><small>'+esc(c.area)+'</small><strong>'+esc(c.title)+'</strong><span>'+esc(clues[id])+'</span></span>','case',id,'incident-row','data-nav="case:'+id+'"')+'</li>').join('')+'</ul>';
}
function conceptMap(){
  const current=route.id||'queue', p=principles[current];
  const branches=junctions.filter(([a,b])=>a===current||b===current).map(([a,b,why])=>[a===current?b:a,why]);
  const suggested=starts.find(([id])=>id===current);
  const bridges=Object.entries(connected).filter(([,q])=>q.topic===current);
  return '<div class="intro concept-intro"><h1>원리 지도</h1><p>증상 하나를 고르세요. 원리를 따라가며 어떤 실험에서 확인할 수 있는지 살펴보세요.</p></div>'
    +'<div class="symptoms" aria-label="증상으로 시작">'+starts.map(([id,label])=>button(label,'concept-center','data-id="'+id+'" aria-pressed="'+pressed(current,id)+'"')).join('')+'</div>'
    +(suggested?'<p class="concept-diagnosis">'+esc(suggested[2])+'</p>':'')
    +'<section class="concept-board" aria-label="선택한 원리와 연결된 원리"><div class="concept-hub"><h2 id="concept-current" tabindex="-1">'+esc(p.name)+'</h2><p>'+esc(p.intro)+'</p>'+button('원리와 작은 실험 열기','topic','data-id="'+current+'"','primary')+'</div>'
    +'<ul class="concept-leaves">'+branches.map(([id,why])=>'<li><button class="concept-leaf" data-do="concept-center" data-id="'+id+'"><strong>'+esc(principles[id].name)+'</strong><span>'+esc(why)+'</span>'+arrow+'</button></li>').join('')+'</ul></section>'
    +'<div class="concept-outlets"><section><h2>어떤 시스템에서 볼까?</h2><ul>'+p.labs.map(id=>'<li>'+branchLink('<span><small>'+esc(cases[id].area)+'</small> '+esc(cases[id].title)+'</span>','case',id,'','data-do="concept-case" data-id="'+id+'"')+'</li>').join('')+'</ul></section>'
    +'<section><h2>Pathfinder에서 이어갈 질문</h2><ul>'+bridges.map(([id])=>'<li>'+branchLink(esc(questions[id].title),'indexed',id,'','data-do="indexed-open" data-id="'+id+'"')+'</li>').join('')+'</ul>'+link('전체 질문에서 찾기','index-open','data-topic="'+current+'"')+'</section></div>'
    +(route.origin?'<div class="row">'+link('← '+cases[route.origin.caseId].area+'의 요청으로 돌아가기','return')+'</div>':'');
}
function miniSpec(id,origin){
  const p=principles[id], originCase=origin?.caseId;
  const lab=explanations[id][originCase]?originCase:p.lab;
  const [key,read,limit=p.limit]=explanations[id][lab];
  return {lab,key,read,limit,moved:originCase&&lab!==originCase};
}
function miniFor(spec){
  const {lab,key}=spec;
  const vals=route.mini?.lab===lab?route.mini.p:route.origin?.caseId===lab?route.origin.p:defaults(lab);
  const c=cases[lab], res=calculate(lab,vals);
  const rows=c.short.slice(0,2).flatMap((s,i)=>{
    const side=i===0?'A':'B';
    const goals=lab==='handoff'?goal(lab,res[side]):null;
    return [metric(res[side],1),metric(res[side],0)].map((m,j)=>({label:s+' '+c.labels[1-j],...m,violations:goals?.[1-j].exceeded??0}));
  });
  const maximum=Math.max(...rows.map(r=>r.max??0),1);
  const range=key==='count'?[1,c.max,1,c.load+' 수']:key==='deadline'?[100,9000,50,'상담 조회 기한 (ms)']:key==='split'?[1,3,1,'결제에 배정할 연결']:[c.minSlots,c.maxSlots,c.step??1,c.capacity];
  return '<h2>작은 실험 · '+esc(c.area)+'</h2>'
    +(spec.moved?'<p>출발 사건에는 이 원리를 직접 확인할 조작이 없어 '+esc(c.area)+' 조건을 열었어요.</p>':'')
    +'<label for="mini"><b>'+esc(range[3])+'</b> <output class="mono">'+vals[key]+'</output></label>'
    +'<input type="range" id="mini" min="'+range[0]+'" max="'+range[1]+'" step="'+range[2]+'" value="'+vals[key]+'" data-key="'+key+'" data-lab="'+lab+'">'
    +'<div class="spark">'+rows.map(r=>'<div class="sparkrow"><span>'+esc(r.label)+'</span><i class="sparkbar" style="width:'+((r.max??0)/maximum*100)+'%"></i><span class="mono">'+seconds(r.max)+(r.misses?' · 중단 '+r.misses+'건':r.violations?' · 목표 초과 '+r.violations+'건':'')+'</span></div>').join('')+'</div>'
    +(rows.some(r=>r.misses)?'<p class="quiet">최장 시간은 완료한 요청만 집계해요.</p>':'')
    +'<div class="row" style="margin-top:10px">'+button('이 조건으로 실험 열기','topic-mini-open','data-id="'+lab+'"','primary')+'</div>';
}
function reading(){
  const d=principles[route.id], origin=route.origin, spec=miniSpec(route.id,origin);
  const vals=route.mini?.lab===spec.lab?route.mini.p:origin?.caseId===spec.lab?origin.p:defaults(spec.lab);
  safeSave(localStorage,exposureKey(spec.lab,vals),true);
  const early=route.id==='isolation'&&origin?.caseId==='concert';
  const industry={queue:['처리기를 늘렸더니 저장소에 부담이 간 이유','https://slack.engineering/scaling-slacks-job-queue/','Slack이 작업 처리기를 늘리자 저장소 조회가 늘면서 Redis 부하가 커졌어요.'],isolation:['일괄 작업이 서비스 DB에 미친 영향','https://slack.engineering/the-query-strikes-again/','Slack은 일괄 삭제가 클러스터에 부담을 주는지 확인하기 위해 삭제 작업을 잠시 멈췄어요.'],coalesce:['여러 서버에서 같은 요청을 모으는 방법','https://discord.com/blog/how-discord-stores-trillions-of-messages','Discord는 동일 채널의 읽기 요청이 같은 경로로 가도록 해 중복 조회를 합쳤어요.']}[route.id];
  return '<div class="crumb"><a href="#/library" data-nav="library">원리</a><span aria-hidden="true">/</span><span>'+esc(d.name)+'</span>'
    +(origin?link('← '+cases[origin.caseId].area+'의 요청으로 돌아가기','return'): '')+link('원리 지도에서 연결 보기','concept-map')+'</div>'
    +'<div class="intro"><h1>'+esc(d.name)+'</h1><p>'+esc(d.intro)+'</p></div>'
    +'<div class="article"><div><section class="story"><h2>'+esc(d.question)+'</h2><p>'+esc(spec.read)+'</p>'
    +(origin?'<p class="quiet">출발점 · '+esc(cases[origin.caseId].area)+' / '+esc(origin.request)+' / '+esc(cases[origin.caseId].short[origin.side.charCodeAt(0)-65])+' / '+seconds(origin.time)+'</p>':'')+'</section>'
    +'<section class="story"><h2>어디서 실패할까?</h2><p>'+esc(spec.limit)+'</p></section><section class="story"><h2>다음 질문</h2><ul class="linklist">'
    +d.related.map(([id,q])=>'<li>'+link(q,'topic','data-id="'+id+'"')+'<small>'+esc(principles[id].name)+'</small></li>').join('')+'</ul></section>'
    +(industry?'<section class="story"><h2>실제 사례</h2><p>'+esc(industry[2])+'</p><p><a target="_blank" rel="noopener noreferrer" href="'+industry[1]+'">'+esc(industry[0])+' ↗</a></p></section>':'')
    +(route.id==='locks'||route.id==='coalesce'?'<section class="story"><h2>조건을 바꿔 확인하기</h2>'+counterexampleControl(route.id==='locks'?'payment':'cache')+'</section>':'')+questionBridges(route.id)
    +'<p><a href="'+d.source[1]+'" target="_blank" rel="noopener noreferrer">'+esc(d.source[0])+' ↗</a></p></div>'
    +'<aside class="inspector">'+miniFor(spec)+'</aside></div><section class="section"><h2>다른 사건에서 적용하기</h2><ul class="linklist">'
    +(early?'<li><span><b>처음 보는 변형</b><br>정산과 결제의 시간 목표를 함께 맞춰 보세요.</span>'+button('새 조건에서 시작','transfer','data-id="handoff"','primary')+'</li>':'')
    +d.labs.filter(id=>id!==origin?.caseId&&!(early&&id==='handoff')&&caseOK(id)).map(id=>'<li><span>'+esc(cases[id].title)+'</span>'+button('사건 열기','transfer','data-id="'+id+'"')+'</li>').join('')+'</ul></section>'+openQuestion();
}
function openQuestion(){
  return '<section class="section"><details id="own-question"><summary>내 질문에서 가지 뻗기</summary><p>지금 보고 있는 조건과 함께 다음에 확인할 원리나 사건을 지도에 연결하세요.</p><div class="question-form"><label for="question-text">무엇이 궁금한가요?</label><input type="text" id="question-text" maxlength="240" value="'+esc(route.questionText)+'"><label for="question-target">어디에서 확인할까요?</label><select id="question-target"><option value="">연결할 곳을 고르세요</option><optgroup label="원리">'+Object.entries(principles).map(([id,p])=>'<option value="principle:'+id+'"'+select(route.questionTarget,'principle:'+id)+'>'+esc(p.name)+'</option>').join('')+'</optgroup><optgroup label="사건">'+Object.entries(cases).map(([id,c])=>'<option value="case:'+id+'"'+select(route.questionTarget,'case:'+id)+'>'+esc(c.area)+'</option>').join('')+'</optgroup></select>'+button('질문을 남기고 열기','question','','primary')+'</div></details></section>';
}
function decisionName(data,choice){
  if(data.caseId==='handoff'&&choice==='B') return '결제 '+data.p.split+' · 정산 '+(4-data.p.split);
  return cases[data.caseId].designs[choice.charCodeAt(0)-65]??(choice==='tie'?'차이 없음':'두 목표 충족 설계 없음');
}
function questionBridges(topic){
  const entries=Object.entries(connected).filter(([,bridge])=>bridge.topic===topic);
  return '<section class="story"><div class="row between"><h2>Pathfinder 질문</h2>'+button('전체 질문에서 찾기','index-open','data-topic="'+topic+'"')+'</div><ul class="linklist">'
    +entries.map(([id])=>'<li>'+link(questions[id].title,'indexed-open','data-id="'+id+'"')+'</li>').join('')+'</ul></section>';
}
function matchingQuestions(){
  const query=route.query??'';
  const matched=route.dailyExact ? exactQuestions(query,route.category) : findQuestions(query,route.category??'');
  const rows=route.experiments?matched.filter(q=>connected[q.id]):matched;
  return questionGroups.flatMap(group=>rows.filter(q=>q.category===group));
}
function indexResult(matched){
  const visible=matched.slice(0,route.shown??pageSize);
  if(!visible.length) return '<p class="empty-results">일치하는 질문이 없어요.</p>'
    +(route.dailyExact&&route.query?'<p><a class="linebutton" href="https://www.google.com/search?q='+encodeURIComponent('"'+route.query+'"')
    +'" target="_blank" rel="noopener noreferrer">‘'+esc(route.query)+'’ 웹에서 검색 ↗</a> <small>새 탭 · 인터넷 필요</small></p>':'');
  return questionGroups.map((category,i)=>{
    const rows=visible.filter(q=>q.category===category);
    if(!rows.length) return '';
    return '<section class="index-group" aria-labelledby="index-group-'+i+'"><h2 id="index-group-'+i+'">'+esc(category)+'</h2><ul class="question-list">'
      +rows.map(q=>{
        const isOpen=route.preview?.id===q.id;
        return '<li>'+branchLink('<span>'+esc(q.title)+'</span>'+(connected[q.id]?'<small class="trial-label">실험 연계</small>':''),'indexed',q.id,'question-row','data-indexed="'+q.id+'" aria-expanded="'+isOpen+'"'+(isOpen?' aria-controls="question-preview"':''))
          +(isOpen?questionPreview(q):'')+'</li>';
      }).join('')+'</ul></section>';
  }).join('')+(visible.length<matched.length?button('질문 더 보기','index-more'):'');
}
function isPinned(q){
  const origin=route.origin?publicState(route.origin):null;
  return historyRecords().some(r=>r.kind==='index-pin'&&r.data.question===q.id&&JSON.stringify(r.data.origin)===JSON.stringify(origin));
}
function relatedLinks(id,preview=false){
  const {items,known}=relatedQuestions(id);
  if(!items.length)return '';
  const heading=known?'이어서 볼 질문':'같은 주제의 질문';
  const action=preview?'index-detail':'index-next';
  return '<section class="related-questions" aria-label="'+heading+'"><h3>'+heading+'</h3><ul class="question-list">'
    +items.map(other=>'<li>'+branchLink(esc(other.title),'indexed',other.id,'','data-do="'+action+'" data-id="'+other.id+'"')+'</li>').join('')+'</ul></section>';
}
function questionPreview(q){
  const bridge=connected[q.id];
  const pinned=isPinned(q);
  return '<div class="index-preview" id="question-preview"><div class="preview-heading"><p>'+(bridge?esc(cases[bridge.lab].area):'Pathfinder 원문')+'</p>'+link('미리보기 닫기','index-close')+'</div>'
    +(localReadings[q.id]?localReading(q.id,true):bridge?'<p>'+esc(bridge.why)+'</p>':'')
    +(bridge||localReadings[q.id]?'':relatedLinks(q.id,true))
    +'<div class="row">'+(bridge?button('이 조건으로 실험 열기','index-experiment','data-id="'+q.id+'"','primary'):'<a class="source-link" href="'+esc(q.url)+'" target="_blank" rel="noopener noreferrer">원문 열기 ↗ <small>새 탭 · 인터넷 필요</small></a>')
    +'<a class="linebutton" href="'+href('indexed',q.id)+'" data-do="index-detail" data-id="'+q.id+'">질문 상세</a>'
    +(pinned?'<span class="quiet">지도에 남긴 질문</span>':link('내 지도에 남기기','index-pin','data-id="'+q.id+'"'))+'</div>'
    +(bridge&&!localReadings[q.id]?relatedLinks(q.id,true):'')+'</div>';
}
function questionIndex(){
  const originating=route.origin;
  const matched=matchingQuestions();
  return '<div class="index-page">'+(originating||route.sourceTopic?'<div class="crumb">'+link('← 출발한 곳으로','index-return')+'</div>':'')
    +'<div class="index-heading"><h1>질문</h1><output id="question-count" role="status" for="question-search category experiments">'+matched.length+'개</output></div>'
    +'<div class="index-filter"><label for="question-search" class="visually-hidden">질문 검색</label><div class="search-field">'
    +'<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="4.75"/><path d="m12 12 4 4"/></svg>'
    +'<input type="search" id="question-search" value="'+esc(route.query)+'" placeholder="질문 검색"></div><label for="category" class="visually-hidden">분야</label><select id="category"><option value="">전체 분야</option>'
    +questionGroups.map(g=>'<option'+select(route.category,g)+'>'+esc(g)+'</option>').join('')+'</select></div>'
    +'<div class="index-options"><label><input type="checkbox" id="experiments"'+(route.experiments?' checked':'')+'>실험 연계만</label>'
    +'<button type="button" class="linebutton" data-do="index-reset"'+(route.query||route.category||route.experiments?'':' hidden')+'>필터 초기화</button></div>'
    +(route.topic?'<details class="linked-questions"><summary>'+esc(principles[route.topic].name)+'에서 이어지는 질문</summary><ul class="question-list">'+Object.entries(connected).filter(([,c])=>c.topic===route.topic).map(([id])=>'<li>'+branchLink(esc(questions[id].title),'indexed',id,'question-row','data-do="index-detail" data-id="'+id+'"')+'</li>').join('')+'</ul></details>':'')
    +'<div id="index-list">'+indexResult(matched)+'</div></div>';
}
function localReading(id, preview=false){
  const reading=localReadings[id];
  if(!reading)return '';
  return '<section class="pathfinder-local"><h2>어떤 원리인가요?</h2><p>'+esc(reading.answer)+'</p>'
    +'<h3>별도 예시</h3><p>'+esc(reading.example)+'</p>'
    +'<details><summary>예시 답 확인</summary><p>'+esc(reading.check)+'</p></details>'
    +(preview?'':'<p><a href="'+esc(reading.url)+'" target="_blank" rel="noopener noreferrer">'+esc(reading.source)
      +' ↗</a> <small>새 탭 · 인터넷 필요</small></p>')+'</section>';
}
function nextReading(id){
  const next=localReadings[id]?.related;
  if(!localReadings[next]||next===id||route.readingTrail?.includes(next))return '';
  return '<section class="related-questions"><h3>이어서 볼 질문</h3>'+branchLink(esc(questions[next].title),'indexed',next,'',
    'data-do="index-next" data-id="'+next+'"')+'</section>';
}
function indexedQuestion(){
  const q=questions[route.id], bridge=connected[route.id];
  const already=isPinned(q);
  const context=route.origin?' · '+cases[route.origin.caseId].area+' · '+route.origin.request+' · '+seconds(route.origin.time):'';
  return '<div class="crumb">'+link('← 질문 목록','index-back')+(route.origin??route.sourceTopic?link('출발 조건으로 돌아가기','index-return'):'')+'</div>'
    +'<div class="intro"><h1>'+esc(q.title)+'</h1><p class="quiet">'+esc(q.category+context)+'</p></div>'
    +'<div class="article"><div class="story">'
    +localReading(q.id)
    +(bridge?(localReadings[q.id]?'':'<p><strong>'+esc(bridge.why)+'</strong></p><p>'+esc(bridge.answer)+'</p>')
      +'<section class="index-trial"><h2>실험에서 확인하기</h2><p>'+esc(bridge.tryIt)+'</p><div class="row">'+button('이 조건으로 실험 열기','index-experiment','','primary')+link(principles[bridge.topic].name+' 살펴보기','index-principle')+'</div></section>'
      +(bridge.source===localReadings[q.id]?.url?'':'<div class="row"><a href="'+esc(bridge.source)
        +'" target="_blank" rel="noopener noreferrer">실험의 기술 근거 ↗</a></div>'):'')
    +(localReadings[q.id]?nextReading(q.id):relatedLinks(q.id))
    +'<p class="footer"><a href="'+esc(q.url)+'" target="_blank" rel="noopener noreferrer">Pathfinder 원문 열기 ↗</a> · 새 탭, 인터넷 필요</p></div>'
    +'<aside class="inspector"><h2>내 지도</h2><p>나중에 질문과 출발 조건을 다시 열 수 있어요.</p>'+button(already?'지도에 남긴 질문':'이 질문을 지도에 남기기','index-pin',already?'disabled':'')+'</aside></div>';
}
function openIndex(topic){
  const sourceTopic=['principle','library'].includes(route.name)?structuredClone(route):null;
  const origin=route.name==='case'?structuredClone(state):route.origin;
  if(route.name==='case'&&isBlind()) {state.assisted=true;if(origin)origin.assisted=true;}
  go('questions','',{origin,topic:topic??null,sourceTopic,attempt:route.name==='case'?latest:route.attempt,originTab:route.name==='case'?tab:route.originTab,originScene:route.name==='case'?captureScene():route.originScene});
}
function indexPayload(id){
  const origin=route.origin??null;
  return {question:id,origin:origin?publicState(origin):null,topic:route.topic??null,parentEvent:route.name==='indexed'?route.viewEvent??null:route.sourceTopic?.topicEvent??null,attempt:route.attempt??null};
}
function openIndexed(id){
  const viewed=route.preview?.id===id ? route.preview.viewEvent : recordIndexView(id);
  const fromList=route.name==='questions';
  if(fromList)route.focusQuestion=route.preview?.id??id;
  const readingTrail=route.name==='indexed'?[...new Set([...(route.readingTrail??[]),route.id])]:[];
  go('indexed',id,{origin:route.origin,topic:route.topic,sourceTopic:route.sourceTopic,originTab:route.originTab,originScene:route.originScene,attempt:route.attempt,viewEvent:viewed,readingTrail,
    fromList,index:fromList?{query:route.query,category:route.category,experiments:route.experiments,shown:route.shown,position:window.scrollY,focusQuestion:route.focusQuestion}:route.index});
}
function recordIndexView(id){
  try{return record('index-view',indexPayload(id)).id;}
  catch(err){notify(err.message);return null;}
}
function openIndexPreview(id){
  if(route.preview?.id===id){closeIndexPreview();return;}
  const replacing=Boolean(route.preview);
  route.focusQuestion=id;
  route.position=scrollY;
  if(!replacing)replace();
  const viewEvent=recordIndexView(id);
  route={...route,preview:{id,viewEvent,canGoBack:!replacing||route.preview.canGoBack}};
  if(!replacing)history.pushState(route,'',location.href);
  updateIndex();
  focusControl('[data-indexed="'+id+'"]')?.scrollIntoView({block:'nearest'});
}
function closeIndexPreview(){
  if(!route.preview)return;
  if(route.preview.canGoBack){history.back();return;}
  const id=route.preview.id;
  route.preview=null;
  updateIndex();
  focusControl('[data-indexed="'+id+'"]')?.scrollIntoView({block:'nearest'});
}
function returnToIndex(){
  if(route.fromList){history.back();return;}
  go('questions','',{origin:route.origin,topic:route.topic,sourceTopic:route.sourceTopic,attempt:route.attempt,originTab:route.originTab,originScene:route.originScene,...route.index});
}
function routeTree(log,focus){
  const owner=r=>r.data.origin?.caseId??r.data.caseId??((r.kind==='index-view'||r.kind==='index-pin')&&!r.data.topic?'questions':'library');
  const byId=new Map(log.map(r=>[r.id,r]));
  const children=new Map(), roots=new Map();
  const add=(map,key,entry)=>{if(!map.has(key))map.set(key,[]);map.get(key).push(entry);};
  function parent(r,i){
    const d=r.data, fallback=(want)=>log.slice(0,i).findLast(e=>e.kind==='topic'&&e.data.id===want&&owner(e)===owner(r))?.id;
    const candidate=r.kind==='decision'?d.predictionRef??d.from:r.kind==='prediction'?d.from
      :d.parentEvent??fallback(r.kind==='transfer'?d.id:d.parent)??d.attempt;
    return candidate!==r.id&&byId.has(candidate)?candidate:null;
  }
  const aliases=new Map();
  for(const r of log){
    if(r.kind!=='index-pin')continue;
    const view=byId.get(r.data.parentEvent);
    if(view?.kind==='index-view'&&view.data.question===r.data.question&&JSON.stringify(view.data.origin)===JSON.stringify(r.data.origin)) aliases.set(r.id,view.id);
  }
  const pinnedViews=new Set(aliases.values());
  const parents=new Map(log.map((r,i)=>{
    const previous=parent(r,i);
    return [r.id,aliases.get(previous)??previous];
  }));
  function safeParent(id){
    const chain=new Set([id]);
    let next=parents.get(id);
    while(next){
      if(chain.has(next)) return null;
      chain.add(next);next=parents.get(next);
    }
    return parents.get(id);
  }
  for(const r of log){
    if(aliases.has(r.id)) continue;
    const next=safeParent(r.id);
    if(next) add(children,next,r);
    else add(roots,owner(r),r);
  }
  const branch=nodes=>nodes.length?'<ul class="graph-branches">'+nodes.map(n=>'<li>'+n+'</li>').join('')+'</ul>':'';
  const node=(id,kind,tag,label,action,detail='')=>'<button type="button" class="graph-node '+kind+'" data-do="'+action+'" data-id="'+id+'" data-graph-record="'+id+'"><small>'+esc(tag)+'</small><strong>'+esc(label)+'</strong>'+(detail?'<span>'+esc(detail)+'</span>':'')+'</button>';
  function draw(r,depth=0){
    const d=r.data;
    let own;
    if(r.kind==='index-view'||r.kind==='index-pin') own=node(r.id,r.kind==='index-view'?'concept':'question',pinnedViews.has(r.id)?'질문 열람 · 고정':r.kind==='index-view'?'질문 열람':'질문 고정',questions[d.question].title,'reopen-index');
    if(r.kind==='topic') own=node(r.id,'concept','따라간 원리',principles[d.id].name,'map-topic');
    if(r.kind==='question'){
      const target=d.targetType==='case'?cases[d.target].area:principles[d.target].name;
      own=node(r.id,'question','내 질문',d.text,'map-topic','→ '+target);
    }
    if(r.kind==='transfer') own=node(r.id,'applied','원리 적용 · '+principles[d.id].name,cases[d.target].area,'transfer-reopen');
    if(r.kind==='prediction') own=node(r.id,'prediction',d.assisted?'비교나 안내를 본 뒤 예상':'비교 전 예상',decisionName(d,d.prediction),'restore');
    if(r.kind==='decision'){
      const prediction=byId.get(d.predictionRef), changed=prediction&&prediction.data.prediction!==d.choice;
      own=node(r.id,'decision',changed?'예상에서 선택을 바꿈':'판단',decisionName(d,d.choice),'restore',d.caseId==='handoff'?'결제와 정산의 목표를 함께 비교':d.from?'다른 사건에서 적용':'');
    }
    if(depth>=14) return own+'<small class="graph-tail">이후 기록은 아래 목록에 있습니다.</small>';
    return own+branch((children.get(r.id)??[]).map(child=>draw(child,depth+1)));
  }
  const matches=r=>[owner(r),r.data.id,r.data.parent,r.data.target,r.data.topic].includes(focus)||r.data.topics?.includes(focus)||(children.get(r.id)??[]).some(matches);
  const tree=[...roots].filter(([id,rows])=>!focus||id===focus||rows.some(matches)).map(([id,rows])=>{
    const title=cases[id]?.area??(id==='questions'?'질문에서 출발':'원리에서 출발');
    const root=caseOK(id)?'<button type="button" class="graph-node incident" data-do="restore" data-id="'+rows[0].id+'"><small>출발 사건</small><strong>'+esc(title)+'</strong></button>'
      :'<strong class="graph-node incident">'+title+'</strong>';
    return '<section class="graph-root">'+root+branch(rows.map(r=>draw(r)))+'</section>';
  }).join('');
  return '<div class="route-tree" role="region" aria-label="질문과 판단의 연결 지도" tabindex="0">'+tree+'</div>';
}
function mapPage(){
  const events=historyRecords();
  const investigations=progressRows();
  const dailyLog=investigations.length?'<section class="section orbit-progress"><h2>조사와 판단</h2><ul class="journal">'
    +investigations.map(row=>'<li><a href="'+esc(row.href)+'"><div><small>'+esc(row.type)+'</small><strong>'+esc(row.title)
      +'</strong></div><span>'+(row.done?'복기':'이어서 풀기')+' <span aria-hidden="true">→</span></span></a>'
      +(row.at?'<time datetime="'+new Date(row.at).toISOString()+'" data-local-at="'+row.at+'">'+esc(mapTime(row.at))+'</time>':'')
      +'</li>').join('')+'</ul></section>':'';
  const log=events.filter(event=>!['review','daily-attempt'].includes(event.kind));
  const ids=(arr)=>[...new Set(arr)];
  const topics=ids(log.flatMap(r=>r.kind==='topic'||r.kind==='transfer'?[r.data.id]:r.kind==='question'?[r.data.parent,r.data.targetType==='principle'?r.data.target:null].filter(Boolean):r.data.topic?[r.data.topic]:r.data.topics??[]));
  const seen=ids(log.flatMap(r=>r.data.origin?[r.data.origin.caseId,...(caseOK(r.data.target)?[r.data.target]:[])]:[r.data.caseId]).filter(Boolean));
  const focus=mapFocus;
  const visible=focus?log.filter(r=>r.data.id===focus||r.data.origin?.caseId===focus||r.data.target===focus||r.data.caseId===focus||r.data.topics?.includes(focus)||r.data.parent===focus||r.data.topic===focus):log;
  const groups=[['출발한 사건',seen.map(id=>[id,cases[id]?.area])],['따라간 원리',topics.map(id=>[id,principles[id]?.name])],['판단한 사건',ids(log.filter(r=>r.kind==='decision').map(r=>r.data.caseId)).map(id=>[id,cases[id]?.area])]];
  const empty='<p class="quiet">아직 조사 기록이 없어요.</p><a class="btn primary" href="#/today" data-nav="today">오늘의 사건 열기</a>';
  const relations=visible.filter(r=>r.kind==='topic'||r.kind==='transfer'||r.kind==='question');
  const branchText=r=>r.data.id?principles[r.data.id].name:r.data.text;
  const destination=r=>r.kind==='question'&&r.data.targetType==='principle'?principles[r.data.target].name:cases[r.data.target]?.area;
  function eventRow(r){
    const d=r.data, c=cases[d.caseId];
    const time=new Date(r.at).toLocaleString('ko-KR',{dateStyle:'short',timeStyle:'medium'});
    if(r.kind==='index-view'||r.kind==='index-pin'){
      return '<li><div class="row"><span class="pill">'+(r.kind==='index-view'?'질문 열람':'질문 고정')+'</span><b>'+esc(questions[d.question].title)+'</b><time>'+esc(time)+'</time></div><div class="row">'
        +link('질문 다시 열기','reopen-index','data-id="'+r.id+'"')+(d.origin?link('출발 요청 복원','restore','data-id="'+r.id+'"'):'')+'</div></li>';
    }
    if(r.kind==='topic'||r.kind==='transfer'||r.kind==='question'){
      const start=d.parent?principles[d.parent].name:d.origin?cases[d.origin.caseId].area:'원리에서 출발';
      const end=branchText(r)+(destination(r)?' → '+destination(r):'');
      return '<li><div class="row"><span class="pill">'+(r.kind==='topic'?'열람':r.kind==='question'?'내 질문':'적용 시작')+'</span><b>'+esc(start)+' → '+esc(end)+'</b><time>'+esc(time)+'</time></div>'
        +'<div class="row">'+(d.origin?link('출발 요청 복원','restore','data-id="'+r.id+'"'):'')+link(r.kind==='question'?'연결 따라가기':'원리 다시 열기','map-topic','data-id="'+r.id+'"')+'</div></li>';
    }
    const name=k=>decisionName(d,k);
    const calc=calculate(d.caseId,d.p);
    const label=(r.kind==='prediction'?'예측':'판단')+(d.assisted?' · 안내나 비교를 본 뒤':r.kind==='prediction'?' · 비교를 열기 전':d.from?' · 다른 사건에 적용':' · 직접 기록');
    const actual=r.kind==='decision'?recordMeasures(d,c,calc):'';
    const loadContext=d.caseId==='handoff'?' · 결제 '+d.p.payments+'건 ('+(d.p.payDelay??0)+'ms 도착)':'';
    const transfer=d.from?log.find(e=>e.id===d.from&&e.kind==='transfer'):null;
    const earlier=transfer?.data.attempt?log.find(e=>e.id===transfer.data.attempt):null;
    const f=r.kind==='decision'&&d.predictionRef?log.find(e=>e.kind==='prediction'&&e.id===d.predictionRef):null;
    const outcome=f?((d.caseId==='handoff'||d.caseId==='concert')
      ?f.data.prediction==='neither'?c.short.slice(0,d.caseId==='handoff'?2:undefined).every((s,i)=>goal(d.caseId,calc[String.fromCharCode(65+i)]).some(g=>g.exceeded))
        :calc[f.data.prediction]?goal(d.caseId,calc[f.data.prediction]).every(g=>!g.exceeded):verdict(calc)===f.data.prediction
      :verdict(calc)===f.data.prediction):null;
    const localChoiceName=f?decisionName(f.data,f.data.prediction):'';
    return '<li data-journal-record="'+r.id+'"><div class="row"><b>'+esc(c.area+' · '+name(r.kind==='prediction'?d.prediction:d.choice))+'</b><span class="pill">'+esc(label)+'</span><time>'+esc(time)+'</time></div>'
      +'<p class="words">'+esc(r.kind==='prediction'?d.reason:d.notes)+'</p><small>'+esc(c.load)+' '+d.p.count+c.unit+loadContext+' · '+esc(c.capacity)+' '+d.p.capacity+' · '+esc(d.request)+'</small>'+actual
      +(f?'<div class="record-context"><p><b>앞선 예상</b> '+esc(localChoiceName)+'</p><p class="'+(outcome?'quiet':'err')+'">'+(outcome?'측정과 맞았어요.':'측정 결과가 예상과 달랐어요.')+'</p>'+link('예상과 당시 조건 열기','restore','data-id="'+f.id+'"')+'</div>':'')
      +(earlier?'<p class="quiet">'+esc(principles[transfer.data.id].name)+' 경로 · '+esc(cases[earlier.data.caseId].area)+'에서 적은 판단 '+link('이전 판단 복원','restore','data-id="'+earlier.id+'"')+'</p>':'')
      +link('이 기록의 조건으로 복원','restore','data-id="'+r.id+'"')+'</li>';
  }
  const recent=[...visible].reverse();
  const decisions=recent.filter(r=>r.kind==='decision');
  const other=recent.filter(r=>r.kind!=='decision');
  return '<div class="map-page"><div class="page-heading"><h1>내 지도</h1><div class="row">'
    +link('기록 내보내기','export')+link('기록 가져오기','import')+'</div></div>'
    +dailyLog+reviewMap(events)
    +(log.length?(decisions.length?'<section class="decision-records"><h2>내 판단</h2><ul class="journal">'+decisions.map(eventRow).join('')+'</ul></section>':'')
      +'<section class="section mapframe"><h2>질문과 판단의 연결</h2>'+routeTree(log,focus)+'<details class="map-index"><summary>사건이나 원리로 좁혀 보기</summary><div class="maplane">'+groups.map(([title,entries])=>'<div><h3>'+title+'</h3>'+entries.filter(([,label])=>label).map(([id,label])=>button(label,'map-focus','data-id="'+id+'" aria-pressed="'+pressed(focus,id)+'"',focus===id?'chosen':'')).join('')+'</div>').join('')+'</div>'
      +(focus?link('전체 경로 보기','map-focus','data-id=""'):'')+'</details>'
      +(relations.length?'<details><summary>연결 목록</summary><div class="paths">'+relations.map(r=>'<div class="pathline"><span>'+esc(r.data.parent?principles[r.data.parent].name:r.data.origin?cases[r.data.origin.caseId].area:'원리에서 출발')+'</span><span aria-hidden="true">→</span>'+link(branchText(r),'map-topic','data-id="'+r.id+'"')+(destination(r)?'<span aria-hidden="true">→</span><span>'+esc(destination(r))+'</span>':'')+'</div>').join('')+'</div></details>':'')+'</section>'
      +(other.length?'<section class="section"><h2>예상과 탐색 기록</h2><ul class="journal">'+other.map(eventRow).join('')+'</ul></section>':''):events.length||dailyLog?'':'<div class="map-empty">'+empty+'</div>')+'</div>';
}
function recordMeasures(d,c,calc){
  const sides=c.short.slice(0,d.side==='C'||d.prediction==='C'||d.choice==='C'?3:2);
  const trace=calc.A.find(row=>row.id===d.request);
  const values=fn=>sides.map((name,i)=>'<small>'+esc(name)+' '+fn(calc[String.fromCharCode(65+i)])+'</small>').join('');
  const measure=trace?'<div class="row"><b>'+esc(labelRequest(c,trace))+' 소요 시간</b>'+values(rows=>{
    const result=rows.find(row=>row.id===d.request);
    return result.outcome==='done'?elapsed(result):'기한 초과 ('+elapsed(result)+')';
  })+'</div>':'';
  return '<div class="record-measures">'+measure+'<div class="row"><b>'+esc(c.labels[1])+' 전체 · 완료 건 중 최장</b>'+values(rows=>{
    const m=metric(rows,1);
    return seconds(m.max)+(m.misses?' · 기한 초과 '+m.misses+'건':'');
  })+'</div></div>';
}
const shift=createShift(main,{record,notify,explore(topic,origin){
  const extra={origin,originScene:{shift:true,position:scrollY},shiftLinked:true};
  if(topic==='questions') go('questions','',{...extra,topic:'queue'});
  else {
    let event;
    try {event=record('topic',{id:topic,origin:publicState(origin),parent:null,attempt:null});}
    catch(err){notify(err.message);}
    go('principle',topic,{...extra,topicEvent:event?.id??null});
  }
}});
const practice=typeof __ORBIT_PRACTICE__ !== 'undefined' && __ORBIT_PRACTICE__ ? createPractice(main,header,notify,mark) : null;
const review=createReview(main,{records:historyRecords,record,notify});
const daily=createDaily({records:historyRecords,record,notify,repaint,current:()=>route,markWork(here){
  if(here.name==='today'&&!here.investigating){
    here.investigating=true;
    replace();
  }
},connect(related,action){
  const dailyReturn={name:route.name,id:route.id,dailyDay:route.dailyDay,dailyPin:route.dailyPin,investigating:route.investigating,fixedDay:route.fixedDay,position:window.scrollY,readingPoint:findReadingPoint(main),
    searchReturn:route.searchReturn,dailyFooter:Boolean($('#daily-next')?.open),dailyPairOpen:Boolean($('#daily-pair')?.open),dailyFocus:'[data-daily="'+action+'"]'};
  const extra={dailyReturn,query:related.query,dailyExact:related.name==='questions'};
  if(related.name==='indexed'){
    extra.viewEvent=recordIndexView(related.id);
  }else if(related.name==='principle'){
    try{extra.topicEvent=record('topic',{id:related.id,origin:null,parent:null,attempt:null}).id;}
    catch(error){notify(error.message);}
  }
  go(related.name,related.id??'',extra);
}});
function render(){
  shift.closeStage();
  main.dataset.page=route.name;
  header.dataset.edition=route.name==='practice'?'practice':'';
  header.dataset.scene='';
  tagHeader();
  if(route.name==='practice'){
    practice.open(route);
    if(route.basicReturn)main.insertAdjacentHTML('afterbegin','<p class="shift-return"><a data-do="basic-return" href="'+
      (route.basicReturn.name==='daily-cases'?href('daily-cases'):href(route.basicReturn.name,route.basicReturn.id))+'">← '+
      (route.basicReturn.name==='daily-cases'?'검색 결과로':'기본 사건으로 돌아가기')+'</a></p>');
    return;
  }
  if(route.name==='review') review.open(route.id);
  main.innerHTML=['today','daily'].includes(route.name)?daily.caseView(route):route.name==='daily-cases'?daily.collection(route):route.name==='review'?review.markup():route.name==='first'?shift.markup():route.name==='case'?lab():route.name==='principle'?reading():route.name==='map'?mapPage():route.name==='questions'?questionIndex():route.name==='indexed'?indexedQuestion():route.name==='library'?conceptMap():catalog(route.name);
  if(route.shiftLinked&&route.name!=='first') main.insertAdjacentHTML('afterbegin',
    '<p class="shift-return"><a href="#/first" data-nav="first">← '+shift.resumeText()+'</a></p>');
  if(route.reviewReturn) main.insertAdjacentHTML('afterbegin',
    '<p class="shift-return"><a href="'+href('review',route.reviewReturn.id)+'" data-nav="review:'+route.reviewReturn.id+'">← AI 설계 검토로 돌아가기</a></p>');
  if(location.search.includes('why=return')||location.search.includes('return=practice')){
    const back=new URL(location.href);back.hash='';back.searchParams.delete('return');
    main.insertAdjacentHTML('afterbegin','<p class="shift-return"><a href="'+esc(back.href)+'">← 원래 실전으로 돌아가기</a></p>');
  }
  if(route.dailyReturn){
    const title=daily.title(route.dailyReturn);
    main.insertAdjacentHTML('afterbegin','<p class="shift-return daily-return"><a data-do="daily-return" href="'+
      href(route.dailyReturn.name,route.dailyReturn.id)+'">← '+esc(title?title+' · 돌아가기':'가상 사건으로 돌아가기')+'</a></p>');
  }
  document.title=(route.name==='today'||route.name==='daily'?daily.title(route)??'오늘의 사건':route.name==='daily-cases'?'사건 검색':route.name==='cases'?'설계 실험':route.name==='review'?'AI 설계 검토':route.name==='first'?'사건 대응':route.name==='case'?cases[route.id].title:route.name==='principle'?principles[route.id].name:route.name==='indexed'?questions[route.id].title:navSections.find(([name])=>name===route.name)[1])+' · '+productName;
  if(route.name==='case'){paintResources();updateStructure();}
  if(route.name==='first')shift.paint();
  if(route.name==='review')review.paint();
}
function hideNotice(){
  clearTimeout(timer);
  const el=$('#status');
  el.hidden=true;
  el.textContent='';
  noticeIncident=null;
}
function notify(value,incident=null){
  const el=$('#status');
  clearTimeout(timer);
  noticeIncident=incident;
  el.textContent=value;el.hidden=false;
  timer=setTimeout(hideNotice,5300);
}
function syncTime(){
  const clock=$('#clock'), seek=$('#time');
  if(!clock||!seek) return;
  clock.value=seconds(state.time);
  seek.value=state.time;
  seek.setAttribute('aria-valuetext',seconds(state.time));
  for(const cur of $$('[data-cursor]')) cur.style.left=state.time/Number(cur.dataset.cursor)*100+'%';
  paintResources();updateStructure();
}
function stop(){
  if(animation) cancelAnimationFrame(animation);
  playing=false;
  if($('#play')) $('#play').textContent='▶ 재생';
}
function play(now){
  if(!playing) return;
  state.time=limitTime(playFrom+(now-playAt)*2);
  syncTime();
  if(state.time>=maxTime()){stop();replace();return;}
  animation=requestAnimationFrame(play);
}
function focusControl(q){
  const target=$(q);
  if(target) target.focus({preventScroll:true});
  return target;
}
function updateIndex(){
  const matched=matchingQuestions();
  $('#index-list').innerHTML=indexResult(matched);
  const count=$('#question-count');
  if(count.value!==matched.length+'개')count.value=matched.length+'개';
  $('[data-do="index-reset"]').hidden=!(route.query||route.category||route.experiments);
  replace();
}
function setQuestionQuery(value){
  if(route.query===value)return;
  route.query=value;
  route.dailyExact=false;
  route.shown=pageSize;
  route.focusQuestion=null;
  updateIndex();
}
function repaint(q){
  const y=scrollY, details=$$('details[open][id]').map(node=>node.id);
  replace();render();
  for(const id of details){const node=document.getElementById(id);if(node)node.open=true;}
  window.scrollTo(0,y);
  if(q) focusControl(q);
}
function setConditions(p){
  if(!paramOK(state.caseId,p)) return false;
  const from=exposureKey(state.caseId,state.p), to=exposureKey(state.caseId,p);
  if(from!==to){
    const drafts=route.conditionDrafts??={};
    const {prediction,reason,choice,notes,predictionRef}=state;
    if(prediction||reason||choice||notes||predictionRef){
      if(!drafts[from]&&Object.keys(drafts).length>=12) delete drafts[Object.keys(drafts)[0]];
      drafts[from]={prediction,reason,choice,notes,predictionRef,latest};
    }
    if(predictionRef)route.previousPrediction=predictionRef;
    const saved=drafts[to]??{};
    const {latest:savedLatest,...draft}=saved;
    state.p=p;state.stage=null;route.demo=null;route.comparisonFrom=null;
    Object.assign(state,{prediction:'',reason:'',choice:'',notes:'',predictionRef:null},draft);
    latest=savedLatest??null;
  }
  return true;
}
function jumpRequest(id,side){
  stop();
  if(side) state.side=side;
  const r=filterBy(id,out,experimentSide());
  if(!r) return;
  state.request=id;state.stage=null;state.time=r.at;
}
function captureScene(){
  return {archFocus:route.archFocus,practice:route.practice,topicPractice:route.topicPractice,demo:route.demo,demoReturn:route.demoReturn,position:window.scrollY,showBoundary,priority:route.priority,conditionDrafts:route.conditionDrafts,previousPrediction:route.previousPrediction,comparisonFrom:route.comparisonFrom};
}
function returnToCase(){
  const scene=route.originScene??{};
  if(scene.shift){go('first','',{position:scene.position});return;}
  go('case',route.origin.caseId,{...scene,lab:route.origin,tab:route.originTab,latest:route.attempt});
  window.scrollTo(0,scene.position??0);
}
function enterTopic(id){
  const origin=route.name==='case'?structuredClone(state):route.origin;
  const parent=route.name==='principle'||(route.name==='library'&&route.id!==id)?route.id||null:null;
  const attempt=route.name==='case'?latest:route.attempt??null;
  let node=null;
  try{node=record('topic',{id,origin:origin?publicState(origin):null,parent,attempt,parentEvent:route.topicEvent??null});}catch(err){notify(err.message);}
  if(origin){
    origin.topics=[...new Set([...(origin.topics??[]),id])];
    if(route.name==='case'){state.topics=origin.topics;if(isBlind()){state.assisted=true;origin.assisted=true;}}
    else route.origin=origin;
  }
  go('principle',id,{origin,attempt,topicEvent:node?.id??null,originTab:route.name==='case'?tab:route.originTab,originScene:route.name==='case'?captureScene():route.originScene});
}
function enterTransfer(id,topic=route.id){
  const origin=route.origin??base(principles[topic].lab);
  const data={id:topic,origin:publicState(origin),target:id,attempt:route.attempt??null,parentEvent:route.topicEvent??null};
  const r=record('transfer',data);
  go('case',id,{lab:{...base(id),from:r.id,topics:[topic]},tab:id==='handoff'?'judgment':'design'});
}
function holdJudgment(kind){
  const prediction=kind==='prediction';
  if(prediction&&(!state.prediction||!state.reason.trim())) throw new Error('설계를 선택하고 예상한 이유를 적어주세요.');
  if(!prediction&&(!state.choice||!state.notes.trim())) throw new Error('설계를 선택하고 판단에 쓴 근거를 적어주세요.');
  if(!prediction&&isBlind()) throw new Error('설계와 부하에서 비교 결과를 먼저 확인하세요.');
  const prior=safeRead(localStorage,exposureKey(state.caseId,state.p))===true||historyRecords().some(r=>r.kind==='decision'&&r.data.caseId===state.caseId&&JSON.stringify(r.data.p)===JSON.stringify(state.p));
  const r=record(kind,{...privateState(state),assisted:state.assisted||Boolean(prediction&&(prior||state.checked&&state.side!=='A'))});
  if(!prediction) latest=r.id;
  if(prediction) state.predictionRef=r.id;
  notify(prediction?'예측을 내 지도에 남겼어요.':'판단을 내 지도에 남겼어요.');
  replace();
  if(prediction&&isBlind()){reveal();}
}
function exposureKey(id,p){
  return 'orbit.paths.v1.compared.'+id+'.'+Object.keys(p).sort().map(k=>p[k]).join('-');
}
function reveal(){
  safeSave(localStorage,exposureKey(state.caseId,state.p),true);
  state.checked=true;
  if(state.caseId==='concert')route.priority=true;
  tab='design';repaint('[data-do="side"][data-side="'+state.side+'"]');
}
function pullRecord(id){
  return historyRecords().find(r=>r.id===id);
}
function download(content=archive(),name='Orbit-기록.json'){
  const url=URL.createObjectURL(new Blob([content],{type:'application/json'}));
  const a=document.createElement('a');
  a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
document.addEventListener('click',async e=>{
  if(e.target.closest('.skip')){
    e.preventDefault();main.focus();main.scrollIntoView();return;
  }
  if(daily.click(e,route))return;
  const indexed=e.target.closest('[data-indexed]');
  if(indexed&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey){
    e.preventDefault();openIndexPreview(indexed.dataset.indexed);return;
  }
  const a=e.target.closest('[data-nav]');
  if(a&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey){
    e.preventDefault();
    const [name,id]=a.dataset.nav.split(':');
    if(name==='first'&&route.name==='first') window.scrollTo(0,0);
    else if(name==='first'&&route.shiftLinked&&route.originScene?.shift) returnToCase();
    else if(name==='daily-cases'){
      if(route.name==='daily-cases')$('#daily-search').focus();
      else go(name,'',route.searchReturn??{});
    }
    else if(name==='daily'&&route.name==='daily-cases'){
      route.dailyFocus='#daily-case-'+id;
      go(name,id,{searchReturn:searchState({...route,position:window.scrollY})});
    }
    else if(name==='principle') enterTopic(id);
    else if(name==='questions'&&route.name==='indexed') returnToIndex();
    else if(name==='questions'&&route.name==='questions') {
      if(route.preview)closeIndexPreview();
      else $('#question-search').focus();
    }
    else if(name==='questions') openIndex(route.name==='review'?'queue':undefined);
    else if(name==='review'&&route.reviewReturn?.id===(id??'')) go(name,id??'',{position:route.reviewReturn.position});
    else go(name,id??'');
    return;
  }
  const target=e.target.closest('[data-do]');
  if(!target) return;
  const {do:action,id,side,view}=target.dataset;
  if(route.name==='map'&&id){
    const parent=target.closest('[data-journal-record]');
    const actionSelector='[data-do="'+CSS.escape(action)+'"][data-id="'+CSS.escape(id)+'"]';
    route.focusRecord=parent?'[data-journal-record="'+CSS.escape(parent.dataset.journalRecord)+'"] '+actionSelector:actionSelector;
  }
  try{
    switch(action){
      case 'basic-return':
        e.preventDefault();history.back();break;
      case 'daily-practice':{
        if(!practice||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)break;
        e.preventDefault();
        route.dailyFocus='#'+target.id;
        const address=new URL(target.href);
        const link=parsePractice(address.search);
        go('practice',link.id,{...link,address:address.href,basicReturn:{name:route.name,id:route.id}});
        break;
      }
      case 'daily-sql':
        if(!practice||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)break;
        e.preventDefault();
        route.dailyFocus='#daily-order-sql';
        go('daily','02-06',{...route,name:'daily',id:'02-06',dailySql:true,sqlFromLink:true,position:scrollY});
        break;
      case 'daily-return':{
        e.preventDefault();
        const source=route.dailyReturn;
        if(source?.name==='today'&&source.dailyDay!==localDay()&&source.dailyPin){
          go('daily',source.dailyPin.id,{...source,name:'daily',id:source.dailyPin.id,fixedDay:source.dailyDay,openDay:source.dailyDay});
        }else if(source)go(source.name,source.id,source);
        break;
      }
      case 'counterexample':{
        const payment=id==='payment', archFocus=payment?'lock':'join';
        const p={...defaults(id),count:payment?20:21,capacity:payment?600:2};
        const {first,time}=witnessTrace(id,calculate(id,p).B);
        const original={...structuredClone(route),position:window.scrollY,...(route.name==='case'?{lab:structuredClone(state),tab,latest}:{} )};
        go('case',id,{demo:id,demoReturn:original,practice:route.practice,archFocus,lab:{...base(id),p,checked:true,assisted:true,side:'B',request:first.id,time}});
        break;
      }
      case 'witness-return':{
        const original=route.demoReturn;
        if(original){go(original.name,original.id,original);window.scrollTo(0,original.position??0);}
        break;
      }
      case 'witness-request':{
        state.request=id;state.stage=null;
        const {first,time,secondTime}=witnessTrace(route.demo,out.B);
        state.time=id===first.id?time:secondTime;
        repaint('[data-do="witness-request"][data-id="'+id+'"]');break;
      }
      case 'concept-map':go('library',route.id,{origin:route.origin,attempt:route.attempt,topicEvent:route.topicEvent,originTab:route.originTab,originScene:route.originScene});break;
      case 'concept-center':{
        if(route.id===id)break;
        const {name,position,id:oldId,...context}=route;
        const fromSymptom=target.closest('.symptoms');
        go('library',id,{...context,position:scrollY});
        focusControl(fromSymptom?'.symptoms [data-id="'+id+'"]':'#concept-current');break;
      }
      case 'concept-case':
        if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)break;
        e.preventDefault();
        if(route.origin)enterTransfer(id,route.id||'queue');else go('case',id);
        break;
      case 'index-open':openIndex(target.dataset.topic);break;
      case 'indexed-open':{
        if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)break;
        e.preventDefault();
        if(['principle','library'].includes(route.name)){
          const {sourceTopic:previous,...from}=structuredClone(route);
          route.sourceTopic=from;route.topic=from.id||'queue';
        }
        openIndexed(id);break;
      }
      case 'index-next':
      case 'index-detail':
        if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)break;
        e.preventDefault();openIndexed(id);break;
      case 'index-close':closeIndexPreview();break;
      case 'index-practice-return':{
        const returnRoute=route.practice;
        go(returnRoute.name,returnRoute.id,{...returnRoute,fromList:false,
          preview:returnRoute.preview?{...returnRoute.preview,canGoBack:false}:null});
        break;
      }
      case 'index-more':{
        const previous=route.shown??pageSize;
        const first=matchingQuestions()[previous];
        route.shown=previous+pageSize;
        updateIndex();
        if(first) $('[data-indexed="'+first.id+'"]').focus();
        break;
      }
      case 'index-reset':{
        route.query='';route.dailyExact=false;route.category='';route.experiments=false;route.shown=pageSize;route.focusQuestion=null;
        $('#question-search').value='';$('#category').value='';$('#experiments').checked=false;
        updateIndex();
        $('#question-search').focus();
        break;
      }
      case 'index-back':returnToIndex();break;
      case 'index-return':{
        if(route.sourceTopic) go(route.sourceTopic.name,route.sourceTopic.id,route.sourceTopic);
        else if(route.origin)returnToCase();
        break;
      }
      case 'index-pin':{
        const entry=indexPayload(id??route.id);
        entry.parentEvent=route.preview?.viewEvent??route.viewEvent??entry.parentEvent;
        record('index-pin',entry);
        if(route.preview){updateIndex();focusControl('[data-indexed="'+route.preview.id+'"]');}
        else repaint();
        notify('출발점과 질문을 내 지도에 남겼어요.');break;
      }
      case 'index-experiment':{
        const bridge=connected[id??route.id], origin=route.origin??base(bridge.lab);
        const transfer=record('transfer',{id:bridge.topic,origin:publicState(origin),target:bridge.lab,attempt:route.attempt??null,parentEvent:route.preview?.viewEvent??route.viewEvent??null});
        const lab={...base(bridge.lab),p:{...defaults(bridge.lab),...bridge.patch},from:transfer.id,topics:[bridge.topic],assisted:true,checked:true};
        if(bridge.side) lab.side=bridge.side;
        if(bridge.request) lab.request=bridge.request;
        if(bridge.time!==undefined) lab.time=bridge.time;
        go('case',bridge.lab,{lab,practice:{...structuredClone(route),position:scrollY}});break;
      }
      case 'index-principle':{
        const id=connected[route.id].topic;
        const r=record('topic',{id,origin:route.origin?publicState(route.origin):null,parent:route.topic??null,attempt:route.attempt??null,parentEvent:route.viewEvent??null});
        go('principle',id,{origin:route.origin,attempt:route.attempt,originTab:route.originTab,originScene:route.originScene,topicEvent:r.id});break;
      }
      case 'reopen-index':{
        const r=pullRecord(id);
        if(r?.data.question) go('indexed',r.data.question,{origin:r.data.origin?{...base(r.data.origin.caseId),...r.data.origin}:null,topic:r.data.topic,attempt:r.data.attempt,viewEvent:r.id});
        break;
      }
      case 'play':
        if(playing){stop();replace();return;}
        if(state.time>=maxTime()) state.time=0;
        playing=true;playFrom=state.time;playAt=performance.now();
        target.textContent='Ⅱ 멈춤';animation=requestAnimationFrame(playAtFrame);
        break;
      case 'rewind':stop();state.time=0;syncTime();replace();break;
      case 'arch-node':{
        const origin=archScene.origins.find(n=>n.id===id);
        if(origin){
          const traces=out[experimentSide()].filter(r=>r.flow===origin.flow);
          const r=traces.find(r=>r.id===state.request)??[...traces].reverse().find(r=>r.at<=state.time)??traces[0];
          state.request=r.id;state.stage=null;
        }else{
          route.archFocus=id;
          const chosen=getTrace();
          const visit=chosen.visits.findIndex(v=>v.node===id&&v.enter<=state.time&&state.time<v.end);
          if(visit!==-1) state.stage=visit;
        }
        const variant=target.closest('svg').classList.contains('arch-narrow')?'narrow':'wide';
        repaint('.arch-'+variant+' [data-do="arch-node"][data-id="'+id+'"]');break;
      }
      case 'arch-request':{
        const selected=selectedArchitectureNode();
        state.request=id;
        state.stage=getTrace().visits.findIndex(v=>v.node===selected&&v.enter<=state.time&&state.time<v.end);
        if(state.stage<0)state.stage=null;
        repaint('.arch-job[data-id="'+id+'"]');break;
      }
      case 'arch-topic':enterTopic(id);break;
      case 'view':state.view=view;repaint('[data-view="'+view+'"]');break;
      case 'side':
      case 'comparison-return':{
        const next=side??route.comparisonFrom;
        if(!next||next===state.side)break;
        stop();route.comparisonFrom=state.side;state.side=next;state.stage=null;
        if(isBlind()&&next==='B')state.assisted=true;
        repaint('[data-do="side"][data-side="'+next+'"]');break;
      }
      case 'request':jumpRequest(id);repaint('#request');break;
      case 'stage':{
        const i=Number(target.dataset.i), v=getTrace().visits[i];
        state.stage=i;state.time=v.enter;stop();repaint('.chartlabel [data-i="'+i+'"]');break;
      }
      case 'metric':jumpRequest(id,side);repaint('#request');break;
      case 'tab':tab=target.dataset.tab;repaint('[data-do="tab"][data-tab="'+tab+'"]');break;
      case 'allocations':
      case 'boundary':showBoundary=!showBoundary;repaint('[data-do="'+action+'"]');if(showBoundary) $('#boundary').scrollIntoView({block:'nearest'});break;
      case 'priority':route.priority=true;state.side='C';state.stage=null;repaint('[data-do="side"][data-side="C"]');break;
      case 'allocation':{
        const split=Number(target.dataset.value);
        if(split){setConditions({...state.p,split});result();}
        state.checked=true;
        const side=split?'B':'A';
        jumpRequest(metric(out[side],1).row,side);repaint('#request');
        $('#bench').scrollIntoView({block:'start'});break;
      }
      case 'jump':{
        const count=Number(target.dataset.count);
        setConditions({...state.p,count});
        result();
        const winner=verdict(out);
        const witness=target.dataset.witness;
        const other=out[witness]?witness:winner==='B'?'A':'B';
        const miss=state.caseId==='concert'&&witness?out[other].find(r=>r.outcome!=='done'||r.end-r.at>(r.flow?3000:11000)):null;
        jumpRequest(miss?.id??metric(out[other],1).row,other);repaint('#request');
        $('#bench').scrollIntoView({block:'start'});break;
      }
      case 'assumptions':{
        const el=$('#inputdetails');el.open=true;el.scrollIntoView({block:'nearest'});el.querySelector('summary').focus();break;
      }
      case 'same-request':{
        const el=$('#same');el.hidden=!el.hidden;
        target.setAttribute('aria-expanded',!el.hidden);
        el.innerHTML=activeDesigns().map((label,i)=>{
          const r=filterBy(state.request,out,String.fromCharCode(65+i));
          return '<span>'+esc(label)+' <b class="mono">'+seconds(r.end-r.at)+'</b>'+(r.outcome==='done'?'':' · 기한 초과')+'</span>';
        }).join('');
        break;
      }
      case 'topic':enterTopic(id);break;
      case 'question-open':{
        const el=$('#own-question');el.open=true;el.scrollIntoView({block:'nearest'});$('#question-text').focus();break;
      }
      case 'question':{
        const text=(route.questionText??'').trim(),[targetType,targetId]=(route.questionTarget??'').split(':');
        if(!text||!targetId) throw new Error('질문을 한 줄 적고 연결할 곳을 고르세요.');
        const origin=route.name==='case'?state:route.origin??base(principles[route.id].lab);
        const data={text,origin:publicState(origin),parent:route.name==='principle'?route.id:null,targetType,target:targetId,attempt:route.name==='case'?latest:route.attempt??null,parentEvent:route.topicEvent??null};
        record('question',data);
        route.questionText=''; route.questionTarget='';
        if(targetType==='case') go('case',targetId);
        else go('principle',targetId,{origin,attempt:data.attempt});
        break;
      }
      case 'return':returnToCase();break;
      case 'transfer':enterTransfer(id);break;
      case 'topic-mini-open':go('case',id,{topicPractice:structuredClone(route),lab:{...(route.origin?.caseId===id?route.origin:base(id)),p:route.mini?.p??(route.origin?.caseId===id?route.origin.p:defaults(id)),checked:true,assisted:true}});break;
      case 'topic-practice-return':go('principle',route.topicPractice.id,route.topicPractice);break;
      case 'save-prediction':holdJudgment('prediction');break;
      case 'save-decision':holdJudgment('decision');break;
      case 'reveal':reveal();break;
      case 'share':{
        const url=new URL(location.href);url.hash='/share/'+encodeURIComponent(JSON.stringify(publicState(state)));
        try{await navigator.clipboard.writeText(url.href);notify('요청과 실험 조건을 담은 링크를 복사했어요.');}
        catch{
          const input=document.createElement('input');input.className='btn wide';input.value=url.href;input.readOnly=true;input.setAttribute('aria-label','이 조건의 공유 주소');target.after(input);input.select();
        }
        break;
      }
      case 'map-focus':mapFocus=mapFocus===id?'':id;repaint();$('.map-index').open=true;focusControl('[data-do="map-focus"][data-id="'+mapFocus+'"]');break;
      case 'restore':{
        const r=pullRecord(id);
        if(!r) return;
        const lab=r.data.origin?{...base(r.data.origin.caseId),...r.data.origin,checked:r.data.origin.side!=='A'}:r.kind==='prediction'?{...r.data,predictionRef:r.id}:r.data;
        go('case',lab.caseId,{lab,tab:r.kind==='decision'||r.kind==='prediction'?'judgment':'design',latest:r.kind==='decision'?r.id:r.data.attempt});break;
      }
      case 'transfer-reopen':{
        const r=pullRecord(id);
        if(r?.kind==='transfer'){
          const recent=historyRecords().findLast(e=>e.data.from===r.id);
          const lab=recent?.data??{...base(r.data.target),from:r.id,topics:[r.data.id]};
          go('case',r.data.target,{lab,latest:recent?.kind==='decision'?recent.id:null,tab:'judgment'});
        }
        break;
      }
      case 'map-topic':{
        const r=pullRecord(id);
        if(r?.kind==='question'&&r.data.targetType==='case') go('case',r.data.target);
        else if(r?.data.origin)go('principle',r.data.id??r.data.target,{origin:{...base(r.data.origin.caseId),...r.data.origin},attempt:r.data.attempt,topicEvent:r.kind==='topic'?r.id:r.data.parentEvent});
        else if(r?.kind==='topic')go('principle',r.data.id,{topicEvent:r.id});
        break;
      }
      case 'export-situation':download(JSON.stringify({format:'orbit-situation/1',situation:publicState(state)},null,2),'Orbit-실험-조건.json');break;
      case 'export':download(practice?.exportText()??archive());break;
      case 'import':$('#import').click();break;
    }
  }catch(err){notify(err.message);}
});
function playAtFrame(now){play(now);}
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&route.name==='questions'&&route.preview&&!composingQuestion&&!event.isComposing){
    event.preventDefault();closeIndexPreview();return;
  }
  if(!event.target.matches('svg [data-do="arch-node"]')||!['Enter',' '].includes(event.key))return;
  event.preventDefault();
  event.target.dispatchEvent(new MouseEvent('click',{bubbles:true}));
});
document.addEventListener('compositionstart',event=>{
  if(event.target.id==='question-search') composingQuestion=true;
});
document.addEventListener('compositionend',event=>{
  if(event.target.id!=='question-search')return;
  composingQuestion=false;
  setQuestionQuery(event.target.value);
});
function dailyFilter(target){
  const key={'daily-search':'dailyQuery','daily-group':'dailyGroup','daily-filter':'dailyFilter'}[target.id];
  if(route.name!=='daily-cases'||!key)return;
  route[key]=target.value;
  $('#daily-list').innerHTML=daily.caseRows(route);
  replace();
}
document.addEventListener('compositionend',e=>dailyFilter(e.target));
document.addEventListener('submit',e=>{
  if(e.target.id!=='daily-judgment')return;
  e.preventDefault();
  void daily.submit(route);
});
document.addEventListener('input',e=>{
  daily.choose(e,route);
  if(!e.isComposing)dailyFilter(e.target);
  const {id,value}=e.target;
  if(!id) return;
  if(id==='question-search'&&!composingQuestion&&!e.isComposing)setQuestionQuery(value);
  if(id==='category'||id==='experiments'){
    if(id==='category')route.category=value;
    if(id==='experiments')route.experiments=e.target.checked;
    route.shown=pageSize;
    route.focusQuestion=null;
    updateIndex();
  }
  if(id==='question-text'){route.questionText=value;replace();}
  if(id==='question-target'){route.questionTarget=value;replace();}
  if(route.name==='case'&&['reason','notes','prediction','choice'].includes(id)){state[id]=value;replace();}
  if(id==='time'){stop();state.time=limitTime(+value);syncTime();replace();}
  if(id==='count'){const display=$('output[for=count]');if(display) display.value=value+mainCase().unit;}
});
document.addEventListener('change',async e=>{
  const t=e.target;
  if(t.id==='import'){
    const f=t.files?.[0];
    try{
      if(!f) return;
      if(f.size>(practice?15_000_000:2_000_000)) throw new Error('기록 파일이 너무 커요.');
      const raw=await f.text();
      let decoded;
      try{decoded=JSON.parse(raw);}catch{/* Let the archive validator describe invalid JSON. */}
      if(decoded?.format==='orbit-situation/1'){
        if(Object.keys(decoded).length!==2||!publicOK(decoded.situation)) throw new Error('실험 조건 파일을 확인하세요.');
        const lab={...base(decoded.situation.caseId),...decoded.situation};
        // Opening a deliberate comparison snapshot restores that design for replay.
        lab.checked=lab.side!=='A';
        go('case',lab.caseId,{lab});
        notify('공유받은 실험 조건을 열었어요.');
      } else {
        const load=()=>practice?practice.importText(raw):{legacy:mergeArchive(raw)};
        const result=navigator.locks?await navigator.locks.request('orbit.paths.archive',load):load();
        const n=(result.practice??0)+(result.legacy??0)+(result.encore??0)+(result.daily??0);
        if(route.name==='map')render();
        notify(n?n+'건을 가져왔어요.':'이미 가진 기록이에요.');
      }
    }catch(err){notify(err.message);}finally{t.value='';}
    return;
  }
  if(t.id==='mini'){
    const {lab,key}=t.dataset;
    const p=route.mini?.p??(route.origin?.caseId===lab?route.origin.p:defaults(lab));
    route.mini={lab,p:{...p,[key]:+t.value}};
    repaint('#mini');return;
  }
  if(route.name!=='case') return;
  if(t.id==='request'){jumpRequest(t.value);repaint('#request');return;}
  if(['count','capacity','deadline','split','payments'].includes(t.id)){
    stop();
    const p={...state.p,[t.id]:t.id==='deadline'?Math.round(t.valueAsNumber*1000):t.valueAsNumber};
    if(!setConditions(p)){
      t.value=t.id==='deadline'?state.p[t.id]/1000:state.p[t.id];notify('입력 범위 '+t.min+'~'+t.max+'와 단위 '+t.step+'을 확인하세요.');return;
    }
    repaint('#'+t.id);
  }
});
window.addEventListener('popstate',()=>{
  const incident=daily.incidentId(route);
  if(incident)saveDailyPosition();
  const next=restored(parseRoute());
  if(route.name==='questions'&&route.preview&&next.name==='questions'&&!next.preview){
    const {query,category,experiments,shown,focusQuestion}=route;
    Object.assign(next,{query,category,experiments,shown,focusQuestion,position:scrollY});
    history.replaceState(next,'',location.href);
  }
  applyRoute(next,Boolean(next.dailyFocus));
});
window.addEventListener('hashchange',()=>{
  const next=parseRoute();
  if(route.name!==next.name||route.id!==next.id||Boolean(route.dailySql)!==Boolean(next.dailySql)) applyRoute(restored(next),true);
  payload=null;
});
window.addEventListener('storage',e=>{
  if((e.key?.startsWith('orbit.paths.v1.event.')||e.key===null)&&route.name==='map') render();
});
let dailyScroll;
window.addEventListener('scroll',()=>{
  clearTimeout(dailyScroll);
  const here=route;
  const incident=daily.incidentId(here);
  if(!incident&&here.name!=='daily-cases')return;
  dailyScroll=setTimeout(()=>{
    if(route!==here)return;
    route.position=scrollY;
    if(incident)saveDailyPosition();
    replace();
  },120);
},{passive:true});
window.addEventListener('pagehide',()=>{
  review.cancel();shift.stop();
  if(route?.name==='practice') practice?.leave();
  if(route){
    route.position=scrollY;
    const incident=daily.incidentId(route);
    if(incident)saveDailyPosition();
    replace();
  }
});
document.addEventListener('focusin', e=>{
  const id=daily.incidentId(route);
  if(id&&main.contains(e.target)&&/^daily-[a-z0-9-]+$/.test(e.target.id))daily.view(id,{focus:e.target.id});
});
for(const event of ['focus','pageshow'])window.addEventListener(event,watchDay);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)watchDay();});
const initial=restored(parseRoute());
history.scrollRestoration='manual';
$('#app-icon').href=favicon;
applyRoute(initial,Boolean(initial.dailyFocus||daily.incidentId(initial)));
replace();
watchDay();
payload=null;
