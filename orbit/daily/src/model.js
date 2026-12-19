import fixture from '../examples/Concert.orbit.json';
import { run, runPriority } from './vendor/lab/engine.ts';
import { arrivals, validateInput } from './vendor/lab/spec.ts';

export const cases = {
  concert: {
    title: '인증 문자가 8초째 안 와요', area: '공연 예매', question: '예매 시작과 동시에 공연 알림이 나갔어요. 첫 인증번호를 기다리는 고객은 아직 로그인하지 못했습니다.',
    task: '첫 인증번호가 어디서 멈췄는지 찾아보세요.', metric: '가장 늦은 인증번호', cost: '가장 늦은 공연 알림',
    labels: ['공연 알림', '인증번호'], designs: ['발송 자리 공유', '인증 자리 전용', '공유 자리에서 인증 우선'], short: ['공유', '전용', '인증 우선'],
    load: '공연 알림', unit: '건', initial: 18, max: 24, slots: 2, minSlots: 2, maxSlots: 6, capacity: '총 발송 자리',
    focus: 3330, focusId: 'F2-0001', resource: ['sms','otp'], topics: ['queue', 'isolation', 'deadline'],
    source: 'Orbit Harbor · Concert.orbit.json',
    assumptions: 'Harbor의 공연 예매 예제 도착표를 사용합니다. 기본 공연 알림은 75ms 간격, 인증번호 4건은 1.950초부터 640ms 간격으로 도착합니다. 자리당 발송은 900ms, 서비스 사이 이동은 320ms입니다. 실험 시간의 0초는 첫 알림 도착이에요. 외부 문자 업체와 휴대전화 전송은 모형에 포함되지 않습니다.',
    change: '두 설계의 총 발송 자리 수는 같아요. 전용 설계에서는 그중 한 자리를 인증번호에 배정합니다.',
  },
  database: {
    title: '조회가 보고서에 막힌다', area: '운영 DB', question: '정산 보고서를 생성하는 동안 고객 상담 화면이 자꾸 시간 초과로 닫힙니다. 두 작업은 같은 DB를 씁니다.',
    task: '상담 조회가 연결을 언제 얻는지 확인하세요.', metric: '가장 늦은 상담 조회', cost: '가장 늦은 보고서',
    labels: ['정산 보고서', '상담 조회'], designs: ['연결 풀 공유', '상담 연결 전용'], short: ['공유', '전용'],
    load: '정산 보고서', unit: '건', initial: 9, max: 20, slots: 3, minSlots: 2, maxSlots: 6, capacity: '총 DB 연결',
    focus: 350, focusId: 'F2-0001', resource: ['db','lookup'], topics: ['isolation','deadline','queue'],
    source: 'Orbit 재현 모델 · 일괄 보고서와 상담 조회',
    assumptions: '보고서는 0.045초 간격으로 도착해 DB 연결을 0.720초 동안 씁니다. 상담 조회 5건은 0.350초부터 0.240초 간격으로 들어와 DB 연결을 0.180초 동안 씁니다. 기한은 요청이 처음 도착한 때부터 셉니다. 모형은 기한이 지나면 작업을 중단하고 연결을 즉시 돌려줍니다. 실제 시스템에서는 취소 신호가 DB에 닿았는지 확인해야 해요.',
    change: '전용 설계는 총 연결 중 하나를 상담에 남깁니다. 두 설계에서 업무별 쿼리 시간은 같아요.',
  },
  cache: {
    title: '캐시가 비는 순간 원본이 멎는다', area: '상품 캐시', question: '상품 상세 캐시가 만료되자 같은 상품을 찾는 요청이 한꺼번에 도착했습니다. 그때 다른 상품까지 느려졌어요.',
    task: '같은 키를 원본에서 몇 번 읽는지, 첫 조회를 기다린 요청은 몇 건인지 세어보세요.', metric: '가장 늦은 다른 상품', cost: '가장 늦은 인기 상품',
    labels: ['인기 상품', '다른 상품'], designs: ['요청마다 재조회', '같은 상품 요청 합치기'], short: ['개별 조회','요청 합치기'],
    load: '인기 상품 요청', unit: '건', initial: 16, max: 24, slots: 2, minSlots: 1, maxSlots: 6, capacity: '원본 동시 조회',
    focus: 230, focusId: 'F2-0001', resource: ['origin','origin'], topics: ['coalesce','queue','isolation'],
    source: 'Orbit 재현 모델 · 단일 프로세스 캐시',
    assumptions: '인기 상품 요청은 32ms 간격, 다른 상품 3건은 230ms부터 380ms 간격이에요. 대상 키는 만료 상태로 시작합니다. 원본 조회에는 620ms, 캐시 확인에는 24ms, 응답에는 28ms가 걸려요. 원본 조회가 끝나면 캐시를 채웁니다. 캐시 확인 종료와 캐시 채움이 같은 시각이면 적중으로 셉니다. 재시도와 장애는 포함하지 않습니다.',
    change: '합치기는 같은 키의 첫 조회가 끝날 때까지 후속 요청을 기다리게 합니다. 원본을 읽는 자리는 그대로예요.',
  },
  handoff: {
    title: '정산과 결제, 둘 다 제시간에', area: '결제 DB 변형',
    question: '자정에 정산이 DB 연결을 먼저 요청합니다. 결제가 바로 뒤에 줄을 서요. 정산은 건당 0.500초, 결제는 건당 0.100초가 걸립니다.',
    task: '연결 4개를 공유할지 나눌지 먼저 예상해 보세요.',
    metric: '가장 늦은 결제', cost: '가장 늦은 정산', labels: ['정산','결제'],
    designs: ['연결 4개 공유','정산과 결제에 나눠 배정','공유 연결에서 결제 먼저'], short: ['공유','분리','결제 먼저'],
    load:'정산 요청', unit:'건', initial:4, max:12, slots:4, minSlots:4, maxSlots:4, capacity:'총 DB 연결',
    focus:0, focusId:'F2-0001', resource:['db','pay'], topics:['isolation','queue','deadline'],
    source:'Orbit 전이 과제 · 정산과 결제의 이중 목표',
    assumptions:'모든 요청은 0ms에 도착합니다. 정산이 먼저 줄을 서고 결제가 뒤따라요. 정산은 500ms, 결제는 100ms 동안 연결을 사용합니다. 목표 시각을 넘겨도 작업은 끝까지 진행합니다.',
    change:'연결은 4개예요. 결제에 배정할 자리를 정하면 나머지는 정산에 배정됩니다.',
  },
  payment: {
    title: '결제 승인은 났는데 주문이 멈춘다', area: '주문 결제', question: '같은 주문번호로 결제 요청이 다시 들어옵니다. 첫 결제의 외부 승인 응답을 기다리는 동안 주문 상태를 바꾸려는 요청도 멈췄어요.',
    task: '어떤 작업이 주문 행 잠금을 오래 쥐고 있는지 찾으세요.', metric: '가장 늦은 주문 확인', cost: '가장 늦은 결제 응답',
    labels: ['결제 요청', '주문 확인'], designs: ['승인까지 잠금 유지', '승인 전에 잠금 해제'], short: ['긴 잠금','짧은 잠금'],
    load: '같은 주문 결제', unit: '건', initial: 12, max: 24, slots: 1100, minSlots: 300, maxSlots: 2400, step: 100, capacity: '외부 승인 시간 (ms)',
    focus: 245, focusId: 'F2-0001', resource: ['lock','lock'], topics: ['locks','coalesce','deadline'],
    source: 'Orbit 재현 모델 · 한 주문의 행 잠금',
    assumptions: '동일 주문의 결제는 35ms 간격으로 들어옵니다. 주문을 잠그고 상태를 확인하는 요청 4건은 245ms부터 180ms 간격으로 들어와 각각 55ms 동안 잠금을 잡습니다. 같은 시각에는 새 결제, 주문 확인, 승인 완료에 따른 재잠금 순서로 줄을 섭니다. 짧은 잠금에서 승인 결과는 기존 줄의 끝에 들어갑니다. 승인 성공만 재현합니다. 실제 구현에는 재시작 후 복구, 승인 결과 대사, 실패·중복 호출 정책이 필요합니다.',
    change: '짧은 잠금은 처리 중 상태와 멱등 키를 먼저 저장합니다. 외부 승인 후 잠금을 다시 얻어 완료 상태를 기록합니다. 같은 키의 결제는 원래 승인을 기다려요.',
  },
};

export function defaults(id) {
  const c = cases[id];
  return { count: c.initial, capacity: c.slots, deadline: id === 'database' ? 1250 : 9000, ...(id==='handoff'?{split:2,payments:6}:{}) };
}

function databaseInput(p) {
  function design(split) {
    const nodes = [
      {id:'api',name:'상담·정산 API',type:'api'},
      {id:'db',name:split?'보고서 연결':'공용 DB 연결',type:'db'},
      ...(split ? [{id:'lookup',name:'상담 전용 연결',type:'db'}] : []),
    ];
    const end = split ? 'lookup' : 'db';
    return {
      project:{version:1,title:'운영 DB',nodes,edges:nodes.slice(1).map(({id})=>({from:'api',to:id}))},
      routes:[{from:'api',via:'',to:'db'},{from:'api',via:'',to:end}],
      services:[{id:'api',slots:32,ms:22,limit:100},{id:'db',slots:p.capacity-Number(split),ms:720,limit:100},
        ...(split ? [{id:'lookup',slots:1,ms:180,limit:100}] : [])],
      pause:null,omit:null,
    };
  }
  return {transit:40,flows:[{name:'정산 보고서',count:p.count,start:0,interval:45,deadline:12000},{name:'상담 조회',count:5,start:350,interval:240,deadline:p.deadline}],A:design(false),B:design(true)};
}

// The Harbor station has a fixed service time. This finite FIFO scheduler
// permits jobs with different durations, including a client deadline.
function fifo(rowList, capacity, firstLane = null) {
  const lanes = Array.from({length:capacity},()=>({until:0,id:null}));
  return rowList.map(row=>{
    const lane=lanes.reduce((free, candidate)=>candidate.until<free.until?candidate:free);
    const start=Math.max(lane.until,row.enter);
    const end=Math.min(start+row.ms,row.due);
    const started=start<row.due;
    const visit={node:row.node,enter:row.enter,start:started?start:null,end,releasedBy:start>row.enter?lane.id:null,stopped:end<start+row.ms,
      ...(firstLane===null?{}:{lane:firstLane+lanes.indexOf(lane)})};
    if(started) Object.assign(lane,{until:end,id:row.id});
    return {...row,end,outcome:end<start+row.ms?'timeout':'done',visits:[...row.visits,visit]};
  });
}
const segment=(node,enter,end)=>({node,enter,start:enter,end});
const waiting=(node,enter,end,releasedBy)=>({node,enter,start:null,end,releasedBy});

function database(p) {
  const input=databaseInput(p);
  const rows=validateInput(input);
  function side(split) {
    const jobs=rows.map(r=>({...r,enter:r.at+62,ms:r.flow?180:720,node:split&&r.flow?'lookup':'db',visits:[segment('api',r.at,r.at+22)]}))
      .sort((a,b)=>a.enter-b.enter||a.flow-b.flow);
    return split
      ? [...fifo(jobs.filter(r=>!r.flow),p.capacity-1),...fifo(jobs.filter(r=>r.flow),1)]
      : fifo(jobs,p.capacity);
  }
  return {rows, A:side(false),B:side(true),names:{api:'업무 API',db:'DB 연결',lookup:'상담 전용 연결'}};
}

function cache(p) {
  const rows=arrivals([{count:p.count,start:0,interval:32,deadline:30000},{count:3,start:230,interval:380,deadline:30000}]);
  function side(join) {
    const lanes=Array.from({length:p.capacity},()=>({until:0,id:null}));
    const first=new Map();
    return [...rows].sort((a,b)=>a.at-b.at||a.flow-b.flow).map(r=>{
      const at=r.at+24;
      const key=r.flow?r.id:'popular';
      const existing=first.get(key);
      const visits=[segment('cache',r.at,at)];
      let ready=at;
      if(existing?.end<=at) {
        // A fill already completed before this lookup.
      } else if(existing&&join) {
        ready=existing.end;
        visits.push(waiting('join',at,ready,existing.id));
      } else {
        const lane=lanes.reduce((free,candidate)=>candidate.until<free.until?candidate:free);
        const start=Math.max(at,lane.until);
        ready=start+620;
        visits.push({...segment('origin',at,ready),start,releasedBy:start>at?lane.id:null});
        Object.assign(lane,{until:ready,id:r.id});
        if(!existing||ready<existing.end) first.set(key,{end:ready,id:r.id});
      }
      visits.push(segment('reply',ready,ready+28));
      return {...r,visits,end:ready+28,outcome:'done'};
    });
  }
  return {rows,A:side(false),B:side(true),names:{cache:'캐시 확인',origin:'원본 조회',join:'같은 상품 응답 대기',reply:'응답 전송'}};
}

function payment(p) {
  const rows=arrivals([{count:p.count,start:0,interval:35,deadline:30000},{count:4,start:245,interval:180,deadline:30000}]);
  function side(short) {
    const approved=65+p.capacity;
    let lock=0, previous=null, published=0;
    // For simultaneous arrivals, checkout (0) and status (1) are queued
    // before the returning approval (2).
    const running=[...rows,{id:'commit',at:approved,flow:2}].sort((a,b)=>a.at-b.at||a.flow-b.flow);
    const output=[];
    for(const r of running) {
      if(r.flow===2&&!short) continue;
      const start=Math.max(lock,r.at);
      const lead=r.id==='F1-0001';
      const end=start+(r.flow===2?45:r.flow===1?55:lead?(short?65:approved+45):34);
      const visit={...segment('lock',r.at,end),start,releasedBy:start>r.at?previous:null};
      if(r.flow===2||lead&&!short) published=end;
      if(r.flow!==2) {
        const visits=[visit];
        if(lead&&short) visits.push(segment('provider',end,approved));
        if(lead&&!short) visits.push(segment('provider',65,approved));
        output.push({...r,visits,end,outcome:'done'});
      } else {
        const leader=output.find(r=>r.id==='F1-0001');
        leader.visits.push(visit);
        leader.end=end;
      }
      lock=end;
      previous=r.flow===2?'F1-0001':r.id;
    }
    for(const r of output) {
      if(r.flow===0 && r.end<published) {
        r.visits.push(waiting('confirm',r.end,published,'F1-0001'));
        r.end=published;
      }
    }
    return output;
  }
  return {rows,A:side(false),B:side(true),names:{lock:'주문 행 잠금',provider:'외부 승인',confirm:'승인 결과 대기'}};
}

export function handoff(p) {
  const rows=arrivals([{count:p.count,start:p.batchAt??0,interval:p.spacing??0,deadline:30000},{count:p.payments,start:p.payDelay??0,interval:p.spacing??0,deadline:30000}]);
  const jobs=rows.map(r=>({...r,enter:r.at+(r.flow?0:(p.hold??0)),ms:r.flow?100:(p.batchMs??500),node:'db',visits:[]}));
  // Only simultaneously arriving jobs change order. All four connections stay shared.
  const paymentFirst=[...jobs].sort((a,b)=>a.enter-b.enter||b.flow-a.flow);
  const first=p.trackLanes?0:null;
  return {rows,A:fifo([...jobs].sort((a,b)=>a.enter-b.enter||a.flow-b.flow),4,first),B:[
    ...fifo(jobs.filter(r=>!r.flow).map(r=>({...r,node:'batch'})),4-p.split,first),
    ...fifo(jobs.filter(r=>r.flow).map(r=>({...r,node:'pay'})),p.split,p.trackLanes?4-p.split:null),
  ],C:fifo(paymentFirst,4,first),names:{db:'공용 DB 연결',batch:'정산 전용 연결',pay:'결제 전용 연결'}};
}
export function goal(id,traces) {
  const thresholds=id==='handoff'?[1000,300]:[11000,3000];
  return thresholds.map((limit,flow)=>({limit,exceeded:traces.filter(r=>r.flow===flow&&(r.outcome!=='done'||r.end-r.at>limit)).length}));
}
export function calculate(id,p) {
  if(id==='database') return database(p);
  if(id==='cache') return cache(p);
  if(id==='payment') return payment(p);
  if(id==='handoff') return handoff(p);
  const {input}=fixture;
  const A=structuredClone(input.A), B=structuredClone(input.B);
  A.services.find(s=>s.id==='sms').slots=p.capacity;
  B.services.find(s=>s.id==='sms').slots=p.capacity-1;
  const configured={...input,A,B,flows:input.flows.map((f,i)=>i?f:{...f,count:p.count})};
  const result=run(configured);
  const priority=runPriority(configured,{node:'sms',flow:1});
  return {rows:result.rows,A:result.A.traces,B:result.B.traces,C:priority.traces,names:Object.fromEntries([...A.project.nodes,...B.project.nodes].map(n=>[n.id,n.name]).concat([['sms','문자 발송 자리'],['otp','인증 전용 자리']]))};
}
export function metric(traces,flow) {
  const rows=traces.filter(r=>r.flow===flow);
  const misses=rows.filter(r=>r.outcome!=='done').length;
  const done=rows.filter(r=>r.outcome==='done').sort((a,b)=>(b.end-b.at)-(a.end-a.at));
  return {misses, max:done.length?done[0].end-done[0].at:null, row:done[0]?.id ?? rows[0]?.id};
}
export function verdict(result) {
  const a=metric(result.A,1), b=metric(result.B,1);
  const delta=a.misses-b.misses || (a.max??0)-(b.max??0);
  return delta>0?'B':delta<0?'A':'tie';
}
export function sweep(id,p) {
  return Array.from({length:cases[id].max},(_,i)=>{
    const count=i+1;
    const result=calculate(id,{...p,count});
    return {count,winner:verdict(result), A:metric(result.A,1),B:metric(result.B,1)};
  });
}
export const seconds = ms=>ms==null?'—':(ms/1000).toFixed(3)+'초';
export const waitTime = v => (v.start??v.end)-v.enter;
