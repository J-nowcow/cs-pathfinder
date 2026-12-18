const esc = value => String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const station = (id,title,capacity,topic,contrast,slot='main') => ({id,title,capacity,topic,contrast,slot});

export function architecture(s,c) {
  const {caseId,p,side}=s, split=side==='B';
  const labels=caseId==='cache'?['같은 상품 키','다른 상품 키']:c.labels;
  const origins=labels.map((title,flow)=>({id:'flow'+flow,title,flow,slot:'source'+flow}));
  const endpoint={id:'response',title:'응답',slot:'end'};
  let resources, routes, caption;
  if(caseId==='cache'){
    resources=[
      station('cache','캐시 확인',null,'coalesce','요청한 값이 캐시에 있는지 먼저 확인해요.','middle'),
      station('origin','원본 조회',p.capacity,'queue','같은 키를 여러 번 읽으면 다른 키도 이 자리 앞에서 기다려요.','upper'),
      ...(split?[station('join','첫 조회 결과 대기',null,'coalesce','같은 키에 한해 첫 조회가 끝나면 결과를 함께 받아요.','lower')]:[]),
    ];
    routes=[['flow0','cache',0],['flow1','cache',1],['cache','origin','both'],['origin','response','both'],['cache','response','hit'],...(split?[['cache','join',0],['join','response',0]]:[])];
    caption=split?'같은 키는 첫 조회의 결과를 기다립니다. 다른 키는 원본에서 읽습니다.':'캐시가 비면 같은 키의 요청도 각각 원본 조회 자리를 얻어야 합니다.';
  } else if(caseId==='payment'){
    resources=[
      station('lock','주문 행 잠금',1,'locks',split?'외부 승인 전에 잠금을 풀어요. 승인 결과를 저장할 때 다시 잡습니다.':'외부 승인을 기다리는 동안에도 주문 행의 잠금을 쥐고 있어요.','middle'),
      station('provider','외부 승인',null,'deadline','외부 승인을 기다리는 동안 주문 행이 잠겨 있는지 확인해 보세요.','upper'),
      ...(split?[station('confirm','승인 결과 대기',null,'coalesce','같은 결제 요청은 원래 승인의 결과를 기다려요.','lower')]:[]),
    ];
    routes=[['flow0','lock',0],['flow1','lock',1],['lock','provider',0],['provider','lock',split?'return':'held'],['lock','response','both'],...(split?[['lock','confirm',0],['confirm','response',0]]:[])];
    caption=split?'처리 중 상태를 저장하고 잠금을 풉니다. 승인 후 다시 잠가 결과를 저장합니다.':'잠금을 잡은 채 외부 승인을 호출합니다. 같은 행을 잠그는 주문 확인도 기다립니다.';
  } else {
    const configs={
      concert:{main:'sms',other:'otp',total:p.capacity,protected:1,shared:'공용 발송소',left:'공연 알림 발송',right:'인증 전용 발송',end:'발송 완료'},
      database:{main:'db',other:'lookup',total:p.capacity,protected:1,shared:'공용 DB 연결 풀',left:'보고서 연결 풀',right:'상담 전용 연결',end:'DB 작업 종료'},
      handoff:{main:split?'batch':'db',other:'pay',total:4,protected:p.split,shared:'공용 DB 연결 풀',left:'정산 전용 연결',right:'결제 전용 연결',end:'DB 작업 종료'},
    };
    const d=configs[caseId];
    endpoint.title=d.end;
    endpoint.wide=caseId==='database'||caseId==='handoff';
    resources=split
      ?[station(d.main,d.left,d.total-d.protected,'isolation','이 자원에는 '+labels[0]+'만 들어와요.','upper'),
        station(d.other,d.right,d.protected,'isolation','이 자원에는 '+labels[1]+'만 들어와요.','lower')]
      :[station(d.main,d.shared,d.total,'queue',side==='C'?'빈 자리가 생기면 대기 중인 인증번호를 먼저 보내요.':'두 종류의 요청이 이 자원을 함께 써요.','main')];
    routes=[['flow0',d.main,0],['flow1',split?d.other:d.main,1],
      [d.main,'response',split?0:'both'],...(split?[[d.other,'response',1]]:[])];
    caption=split?'두 흐름은 전용 자원을 따로 씁니다. 전체 자리 수는 공유 설계와 같습니다.'
      :side==='C'?'자리는 공유합니다. 다음 빈 자리에는 인증번호가 먼저 들어갑니다.'
      :'두 흐름이 같은 자원 앞에서 만납니다. 먼저 줄에 선 요청부터 자리를 얻습니다.';
  }
  return {origins,resources,endpoint,routes,caption};
}

export function focusedResource(scene,trace,time,preferred) {
  const ids=new Set(scene.resources.map(node=>node.id));
  if(ids.has(preferred)) return preferred;
  const visits=trace?.visits.filter(visit=>ids.has(visit.node))??[];
  const currentOrNext=visits.find(visit=>time<visit.end);
  return (currentOrNext??visits.at(-1))?.node??scene.resources[0].id;
}

export function nodeActivity(rows,id,time) {
  const waiting=[],busy=[];
  for(const row of rows) for(const visit of row.visits){
    if(visit.node!==id||visit.enter>time||time>=visit.end) continue;
    (visit.start===null||time<visit.start?waiting:busy).push({row,visit});
  }
  waiting.sort((a,b)=>a.visit.enter-b.visit.enter||(a.visit.start??Infinity)-(b.visit.start??Infinity)||a.row.id.localeCompare(b.row.id));
  busy.sort((a,b)=>a.visit.start-b.visit.start||a.row.id.localeCompare(b.row.id));
  return {waiting,busy};
}

export function cacheEvidence(rows,through=Infinity) {
  return [0,1].map(flow=>{
    const group=rows.filter(r=>r.flow===flow);
    const observed=(r,id)=>r.visits.find(v=>v.node===id&&v.enter<=through);
    const originRead=group.filter(r=>{const v=observed(r,'origin');return v&&v.start!==null&&v.start<=through;}).length;
    const joined=group.filter(r=>observed(r,'join')).length;
    const queued=group.filter(r=>{const v=observed(r,'origin');return v&&v.start>v.enter&&v.enter<through;}).length;
    const hit=group.filter(r=>r.visits[0].end<=through&&!r.visits.some(v=>v.node==='origin'||v.node==='join')).length;
    return {originRead,joined,queued,hit};
  });
}

function geometry(scene,narrow) {
  const hasMiddle=scene.resources.some(n=>n.slot==='middle');
  const endWidth=scene.endpoint.wide?106:81;
  const desktop={
    source0:[20,53,130,50],source1:[20,155,130,50],main:[242,84,248,90],
    middle:[179,92,162,72],upper:hasMiddle?[376,13,154,75]:[242,25,248,84],
    lower:hasMiddle?[376,169,154,75]:[242,151,248,84],end:[638-endWidth,103,endWidth,51],
  };
  const mobile={
    source0:[10,12,150,44],source1:[178,12,150,44],main:[42,101,254,95],
    middle:[73,96,192,63],upper:hasMiddle?[10,209,151,76]:[10,102,151,82],
    lower:hasMiddle?[178,209,151,76]:[178,102,151,82],
    end:hasMiddle?[117,327,104,42]:[117,241,104,42],
  };
  return narrow?mobile:desktop;
}

function responsePort(kind,y){
  if(kind==='hit')return 0;
  return y<80?-11:y>155?11:0;
}

function wire(a,b,kind,narrow,fromMiddle,toResponse) {
  const [ax,ay,aw,ah]=a, [bx,by,bw,bh]=b;
  if(narrow){
    const x=ax+aw/2, dx=bx+bw/2, y=ay+ah, dy=by;
    if(kind==='return'||kind==='held') return 'M '+(ax+aw)+' '+(ay+22)+' C 167 '+(ay+4)+' 165 '+(by+34)+' '+(bx+26)+' '+(by+bh);
    if(toResponse&&fromMiddle) return 'M '+(ax+aw)+' '+(ay+22)+' H 334 V 350 H '+(bx+bw);
    const gap=(dy-y)*.52;
    return 'M '+x+' '+y+' C '+x+' '+(y+gap)+' '+dx+' '+(dy-gap)+' '+dx+' '+dy;
  }
  const x=ax+aw, y=ay+ah/2, dx=bx, dy=by+bh/2+(toResponse?responsePort(kind,ay):0);
  if(kind==='return'||kind==='held') return 'M '+(ax+24)+' '+(ay+ah)+' C '+(ax+20)+' '+(ay+ah+35)+' '+(bx+bw+32)+' '+(dy-10)+' '+(bx+bw)+' '+dy;
  if(toResponse&&fromMiddle) return 'M '+(ax+aw)+' '+y+' C '+(x+60)+' '+y+' '+(dx-50)+' '+dy+' '+dx+' '+dy;
  const gap=(dx-x)*.52;
  return 'M '+x+' '+y+' C '+(x+gap)+' '+y+' '+(dx-gap)+' '+dy+' '+dx+' '+dy;
}

function visual(scene,narrow,selected) {
  const g=geometry(scene,narrow), suffix=narrow?'narrow':'wide';
  const hasMiddle=scene.resources.some(n=>n.slot==='middle');
  const nodes=[...scene.origins,...scene.resources,scene.endpoint];
  const byId=Object.fromEntries(nodes.map(n=>[n.id,n]));
  const height=narrow?(hasMiddle?383:295):252;
  const arrows=scene.routes.map(([a,b,k])=>{
    const curve=wire(g[byId[a].slot],g[byId[b].slot],k,narrow,byId[a].slot==='middle',b===scene.endpoint.id);
    return '<path class="arch-wire flow-'+k+'" data-arch-from="'+a+'" data-arch-to="'+b+'" data-arch-flow="'+k+'" d="'+curve+'" '+(k==='held'?'':' marker-end="url(#arch-'+suffix+'-'+k+')"')+'/>';
  }).join('');
  const defs='<defs>'+[0,1,'both','hit','return'].map(k=>'<marker id="arch-'+suffix+'-'+k+'" viewBox="0 0 9 10" refX="8" refY="5" markerUnits="userSpaceOnUse" markerWidth="6" markerHeight="7" orient="auto"><path class="flow-'+k+'" d="M0 0 L9 5 L0 10 Z"/></marker>').join('')+'</defs>';
  const blocks=nodes.map(n=>{
    const [x,y,w,h]=g[n.slot], resource=n.topic!==undefined, endpoint=n.id==='response';
    const cls=resource?'has-resource':endpoint?'is-end':'is-source flow-'+n.flow;
    const attrs=endpoint?'':' role="button" tabindex="0" data-do="arch-node" data-id="'+n.id+'" aria-label="'+esc(n.title)+'" aria-pressed="'+(selected===n.id)+'"';
    return '<g class="arch-object '+cls+'" data-arch-id="'+n.id+'" transform="translate('+x+' '+y+')"'+attrs+'>'
      +'<rect class="arch-block" width="'+w+'" height="'+h+'" rx="9"/><text class="arch-label" x="'+(endpoint?w/2:10)+'" y="'+(endpoint?30:20)+'"'+(endpoint?' text-anchor="middle"':'')+'>'+esc(n.title)+'</text>'
      +(resource?'<text class="arch-stat" data-arch-stat="'+n.id+'" x="10" y="39"></text><g data-arch-slots="'+n.id+'" transform="translate(10 48)"></g><g data-arch-queue="'+n.id+'" transform="translate(10 64)"></g>'
        :endpoint?'':'<text class="arch-stat" data-arch-stat="'+n.id+'" x="10" y="36"></text>')+'</g>';
  }).join('');
  return '<svg class="arch-svg arch-'+suffix+'" viewBox="0 0 '+(narrow?338:650)+' '+height+'" role="group" aria-label="요청이 이동하는 구조도">'+defs+arrows+blocks+'</svg>';
}

export function renderArchitecture(scene,selected) {
  return '<section class="arch-pane" aria-label="시스템 구조"><div class="arch-heading"><h2>시스템 구조</h2><span>'+esc(scene.caption)+'</span></div>'
    +visual(scene,false,selected)+visual(scene,true,selected)
    +'<div class="arch-foot" id="arch-foot"></div></section>';
}

function setText(node,value) {
  if(node.textContent!==value) node.textContent=value;
}

export function paintArchitecture(root,scene,s,c,rows,selected) {
  const trace=rows.find(row=>row.id===s.request);
  const failed=trace&&s.time>=trace.end&&trace.outcome!=='done';
  const failedAt=failed?trace.visits.at(-1)?.node:null;
  const keys=trace?.visits.filter(v=>v.enter<=s.time).map(v=>v.node)??[];
  root.querySelectorAll('[data-arch-from]').forEach(el=>{
    const {archFrom:a,archTo:b,archFlow:flow}=el.dataset;
    const source=a.startsWith('flow'), ends=b==='response', hit=flow==='hit';
    const matches=flow===String(trace?.flow)||flow==='both'||flow==='return'||flow==='held'||hit;
    const hasFrom=source?s.time>=trace?.at:keys.includes(a);
    const hasTo=ends?s.time>=trace?.end&&trace?.outcome==='done':keys.includes(b);
    const takesHit=hit?keys.includes('cache')&&!trace?.visits.some(v=>v.node==='origin'||v.node==='join'):true;
    const takesReturn=flow==='return'?trace?.visits.filter(v=>v.node==='lock').length===2&&trace.visits.at(-1).enter<=s.time:true;
    el.classList.toggle('followed',Boolean(matches&&hasFrom&&hasTo&&takesHit&&takesReturn));
  });
  const live=new Map(scene.resources.map(n=>[n.id,nodeActivity(rows,n.id,s.time)]));
  for(const n of scene.resources){
    const {waiting,busy}=live.get(n.id);
    const description=n.capacity===null
      ?(n.id==='join'||n.id==='confirm'?'대기 '+waiting.length+'건':'처리 '+busy.length+'건')
      :'대기 '+waiting.length+' · '+busy.length+'/'+n.capacity+'자리 사용';
    root.querySelectorAll('[data-arch-stat="'+n.id+'"]').forEach(el=>setText(el,description));
    root.querySelectorAll('[data-arch-id="'+n.id+'"]').forEach(el=>{
      el.setAttribute('aria-pressed',n.id===selected);
      el.classList.toggle('engaged',busy.length>0||waiting.length>0);
      el.classList.toggle('arch-failed',n.id===failedAt);
      el.setAttribute('aria-label',n.title+' · '+description+(n.id===failedAt?' · 기한 초과':''));
    });
    const counts=n.capacity??Math.min(waiting.length,6);
    const dots=Array.from({length:counts},(_,i)=>{
      const job=busy[i];
      const x=(n.capacity===null?18:20)*i;
      return '<rect class="arch-slot '+(job?'taken flow-'+job.row.flow:waiting[i]&&n.capacity===null?'queued':'')+'" x="'+x+'" y="1" width="16" height="11" rx="2"/>';
    }).join('');
    const queue=n.capacity===null?'':waiting.slice(0,18).map(({row},i)=>'<path class="arch-wait-cell flow-'+row.flow+'" d="M '+(i*6)+' 4 v-4"/>').join('');
    root.querySelectorAll('[data-arch-queue="'+n.id+'"]').forEach(el=>{
      if(el.markup!==queue){el.innerHTML=queue;el.markup=queue;}
    });
    root.querySelectorAll('[data-arch-slots="'+n.id+'"]').forEach(el=>{
      if(el.markup!==dots){el.innerHTML=dots;el.markup=dots;}
    });
  }
  for(const f of scene.origins){
    const arrived=rows.filter(r=>r.flow===f.flow&&r.at<=s.time).length;
    const done=rows.filter(r=>r.flow===f.flow&&r.outcome==='done'&&r.end<=s.time).length;
    root.querySelectorAll('[data-arch-stat="'+f.id+'"]').forEach(el=>setText(el,arrived+'건 도착 · '+done+'건 완료'));
  }
  const focus=scene.resources.find(n=>n.id===selected)??scene.resources[0];
  const current=live.get(focus.id);
  const detail=root.querySelector('#arch-foot');
  const requestButton=({row})=>'<button class="arch-job '+(row.flow?'flow-one':'flow-zero')+'" data-do="arch-request" data-id="'+row.id+'" aria-pressed="'+(s.request===row.id)+'">'+esc(c.labels[row.flow]+' '+Number(row.id.slice(3)))+'</button>';
  const jobs=(title,entries)=>{
    const primary=entries.slice(0,4);
    const selected=entries.findIndex(({row})=>row.id===s.request);
    if(selected>=4)primary.push(entries[selected]);
    return '<div class="arch-jobs"><strong>'+title+' '+entries.length+'</strong>'+primary.map(requestButton).join('')+(entries.length>primary.length?'<small>외 '+(entries.length-primary.length)+'건</small>':'')+'</div>';
  };
  const summary=s.caseId==='cache'?('<table class="cache-count"><caption>현재 시점까지의 조회 횟수</caption><thead><tr><th scope="col">요청</th><th scope="col">원본 읽기</th><th scope="col">원본 자리 대기</th><th scope="col">첫 조회 대기</th><th scope="col">캐시 적중</th></tr></thead><tbody>'
    +cacheEvidence(rows,s.time).map((r,i)=>'<tr><th scope="row">'+(i?'다른 키':'같은 키')+'</th><td>'+r.originRead+'</td><td>'+r.queued+'</td><td>'+r.joined+'</td><td>'+r.hit+'</td></tr>').join('')+'</tbody></table>'):'';
  const context=trace?'<p class="arch-selected"><strong>'+esc(c.labels[trace.flow]+' '+Number(trace.id.slice(3)))+'</strong> · '+(s.time<trace.at?'도착 전':failed?'<span class="err">기한 초과</span>':s.time>=trace.end?'응답 완료':current.waiting.some(({row})=>row.id===trace.id)?'선택한 지점에서 대기 중':current.busy.some(({row})=>row.id===trace.id)?'선택한 지점에서 처리 중':'다른 단계에 있음')+'</p>':'';
  const insight='<div class="arch-inspect"><div><h3>'+esc(focus.title)+'</h3><p>'+esc(focus.contrast)+'</p></div><button class="linebutton arch-more" data-do="arch-topic" data-id="'+focus.topic+'">이 지점의 원리 →</button></div>'
    +'<div class="arch-roster">'+jobs('처리 중',current.busy)+jobs('대기 중',current.waiting)+'</div>'+context+summary;
  // Keep the selected element alive during playback. The inspector is replaced
  // only when its visible roster or counter actually changes.
  if(detail.markup!==insight){
    const active=detail.contains(document.activeElement)?document.activeElement.dataset:null;
    const selectedRequest=active?.id, selectedAction=active?.do;
    detail.innerHTML=insight;detail.markup=insight;
    if(selectedAction){
      const next=[...detail.querySelectorAll('[data-do]')].find(el=>el.dataset.do===selectedAction&&el.dataset.id===selectedRequest);
      (next??detail.querySelector('[data-do="arch-topic"]'))?.focus({preventScroll:true});
    }
  }
}
