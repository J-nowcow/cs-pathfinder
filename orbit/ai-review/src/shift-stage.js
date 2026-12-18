import {duration, labels, snapshot, ticket} from './shift-model.js';

const poolName = {sms:'문자 발송', otp:'인증 전용', db:'공유 연결', batch:'정산 전용', pay:'결제 전용'};
const stageStatus = {web:'예매 웹 처리 중',seats:'좌석 API 처리 중',queue:'알림 접수 중',login:'로그인 API 처리 중'};

export function ticketStatus(row, visit, time) {
  if (time < row.at) return '도착 전';
  if (time >= row.end) return '처리 완료';
  if (time < visit.enter) {
    const now = row.visits.find(v=>v.enter<=time&&time<v.end);
    if (now) return stageStatus[now.node];
    return row.visits.find(v=>time<v.enter)===row.visits.at(-1) ? '발송소로 이동 중' : '다음 구간으로 이동 중';
  }
  return time < visit.start ? '자리 대기 중' : '처리 중';
}

export function stageMarkup(inc, replay) {
  const concert = inc==='concert';
  const count = replay.lanes.length;
  const devices = replay.lanes.map(({pool},i)=>{
    return '<div class="shift-machine"><div class="shift-machine-head"><b>'+(concert?'발송 ':'연결 ')+(i+1)+'</b>'
      + '<span>'+poolName[pool]+'</span></div><div class="shift-machine-mouth"><div class="shift-dock" data-dock="'+i+'"></div>'
      + '<span class="shift-slot-empty">빈 자리</span></div><div class="shift-machine-foot"><span data-finish></span>'
      + '<i aria-hidden="true"></i></div></div>';
  }).join('');
  const waitingMax = Math.max(1,...replay.points.map(time=>snapshot(replay,time).queue.length));
  return '<div id="shift-stage" class="shift-stage"><div class="shift-route-row">'
    + '<span>들어온 요청</span><span aria-hidden="true">→</span><span>'+ (concert?'발송 자리':'DB 연결') +'</span>'
    + '<span aria-hidden="true">→</span><span>완료 <b id="shift-done"></b></span></div>'
    + '<div class="shift-port-floor"><div class="shift-waypoint shift-entry"><div id="shift-in" class="shift-dock"></div>'
    + '<span>'+ (concert?'접수·이동':'접수') +'</span></div><div class="shift-machines" data-count="'+count+'" style="--machine-count:'+count+'">'+devices+'</div>'
    + '<div class="shift-waypoint shift-exit"><div id="shift-out" class="shift-dock"></div><span>'+ (concert?'발송 완료':'완료 전표') +'</span></div></div>'
    + '<div class="shift-queue"><div class="shift-queue-head"><b>대기줄 <span id="shift-count"></span></b><span id="shift-usage"></span></div>'
    + '<div id="shift-queue" class="shift-rail">'
    + Array.from({length:waitingMax},(_,i)=>'<div class="shift-rail-anchor" data-line="'+i+'"></div>').join('')
    + '</div><p class="shift-queue-note" id="shift-queue-note"></p></div>'
    + '<div class="shift-slips">' + replay.rows.map(row =>
      '<button type="button" class="shift-slip shift-slip-away" data-shift="inspect-ticket" data-value="'+row.id
      + '" aria-label="'+labels[inc][row.flow]+' '+ticket(inc,row)+' 추적" tabindex="-1" aria-hidden="true" disabled>'
      + '<b>'+ticket(inc,row)+'</b></button>').join('') + '</div></div>';
}

export function attachStage(root, onResize) {
  if (!root) return null;
  const ref = key => root.querySelector('#shift-'+key);
  const anchors = [...root.querySelectorAll('.shift-dock,.shift-rail-anchor')];
  const slips = Array.from(root.querySelectorAll('.shift-slip'),node=>({id:node.dataset.value,node}));
  const machines = [...root.querySelectorAll('.shift-machine')].map((node,index)=>({
    node, anchor:node.querySelector('[data-dock="'+index+'"]'), finish:node.querySelector('[data-finish]'),
  }));
  let geometry;
  const resize = new ResizeObserver(()=>{geometry=null;onResize();});
  resize.observe(root);

  function coordinates() {
    if (geometry) return geometry;
    const stage = root.getBoundingClientRect();
    geometry = new Map(anchors.map(anchor=>{
      const bounds=anchor.getBoundingClientRect();
      return [anchor,{x:bounds.left+bounds.width/2-stage.left,y:bounds.top+bounds.height/2-stage.top}];
    }));
    return geometry;
  }

  function paint(inc, replay, time, selected, phase) {
    const current=snapshot(replay,time);
    const locations=new Map();
    const display=(row,anchor,kind)=>locations.set(row.id,{row,anchor,kind});
    const activeCount=current.active.filter(lane=>lane.working).length;
    ref('done').textContent=current.done.length+' / '+replay.rows.length;
    ref('count').textContent=current.queue.length+'건';
    ref('usage').textContent=activeCount+' / '+machines.length+' 사용 중';
    const queueIndex=current.queue.findIndex(v=>v.row.id===selected.id);
    ref('queue-note').textContent=queueIndex>=0
      ? ticket(inc,selected)+' 앞에 '+queueIndex+'건 · 아직 작업대에 닿지 않은 요청 '+current.future+'건'
      : (current.queue.length?'':'줄이 비었어요. ')+'아직 작업대에 닿지 않은 요청 '+current.future+'건';
    current.queue.forEach((v,i)=>display(v.row,root.querySelector('[data-line="'+i+'"]'),'queue'));
    current.active.forEach(({working},i)=>{
      const machine=machines[i];
      machine.node.classList.toggle('running',Boolean(working));
      machine.node.classList.toggle('tracking',working?.row.id===selected.id);
      if(working) {
        display(working.row,machine.anchor,'dock');
        machine.finish.textContent=duration(inc,working.end)+' 완료';
        machine.node.style.setProperty('--fill',(time-working.start)/(working.end-working.start)*100+'%');
      } else {
        machine.finish.textContent='';
        machine.node.style.removeProperty('--fill');
      }
    });
    const finished=current.done.includes(selected)?selected:[...current.done].sort((a,b)=>b.end-a.end).find(row=>time-row.end<(inc==='concert'?370:130));
    if(finished) display(finished,ref('out'),'out');
    if(selected.at<=time && replay.visits.find(v=>v.row.id===selected.id).enter>time) display(selected,ref('in'),'in');

    const layout=coordinates();
    for(const {id,node} of slips) {
      const loc = locations.get(id);
      const here = Boolean(loc);
      const chosen = id===selected.id;
      const fallback = time>=replay.rows.find(row=>row.id===id).end ? ref('out') : ref('in');
      const point=layout.get(loc?.anchor??fallback);
      node.style.setProperty('--x',point.x+'px');
      node.style.setProperty('--y',point.y+'px');
      if (here) node.dataset.placement=loc.kind;
      else delete node.dataset.placement;
      node.classList.toggle('shift-slip-away',!here);
      node.classList.toggle('shift-slip-focus',chosen);
      node.classList.toggle('shift-slip-short',loc?.row.flow===1);
      const interactive = here && (phase!=='trace'||chosen);
      node.disabled = !interactive;
      node.tabIndex = interactive ? 0 : -1;
      if(interactive) node.setAttribute('aria-pressed',String(chosen));
      if(here) node.removeAttribute('aria-hidden');
      else node.setAttribute('aria-hidden','true');
    }
  }
  return {paint, close:()=>resize.disconnect()};
}
