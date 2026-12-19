import { cases, defaults, calculate, metric } from './model.js';
import { principles } from './principles.js';
import { hasQuestion } from './pathfinder.js';
import { validDailyAttempt } from './daily-model.js';
import { validReview } from './review-model.js';

export const schema='orbit-paths/1';
const prefix='orbit.paths.v1.event.';
const uuid=/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/;
const key=(o,k)=>Object.hasOwn(o,k);
const object=o=>o!==null&&typeof o==='object'&&!Array.isArray(o);
const shape=(o,keys)=>object(o)&&Object.keys(o).length===keys.length&&keys.every(k=>key(o,k));
const int=(n,a,b)=>Number.isSafeInteger(n)&&n>=a&&n<=b;
export const newId=()=>globalThis.crypto.randomUUID();
const text=(s,n)=>typeof s==='string'&&s.length<=n;
const pick=(x,set)=>typeof x==='string'&&Object.hasOwn(set,x);
export const caseOK=id=>pick(id,cases);
export const topicOK=id=>pick(id,principles);
const pred=s=>['','A','B','C','tie','neither'].includes(s);
export const hasId=id=>typeof id==='string'&&uuid.test(id);

export function paramOK(id,p){
  if(!caseOK(id)) return false;
  const c=cases[id];
  const keys=Object.keys(defaults(id));
  if(id==='handoff'&&object(p)&&key(p,'payDelay')) {
    if(p.payDelay!==1) return false;
    keys.push('payDelay');
  }
  return shape(p,keys)&&int(p.count,1,c.max)&&int(p.capacity,c.minSlots,c.maxSlots)
    &&p.capacity%(c.step??1)===0&&int(p.deadline,100,9000)
    &&(!Object.hasOwn(p,'split') || int(p.split,1,3)&&int(p.payments,1,12));
}
export function base(id){
  return {caseId:id,p:defaults(id),side:'A',request:cases[id].focusId,time:cases[id].focus,stage:null,
    prediction:'',reason:'',choice:'',notes:'',checked:false,topics:[],from:null,assisted:false,predictionRef:null,view:'architecture'};
}
export function publicState(s){
  const {caseId,p,side,request,time,stage,view}=s;
  return {caseId,p,side,request,time,stage,view};
}
export function privateState(s){
  return {...publicState(s),prediction:s.prediction,reason:s.reason,choice:s.choice,notes:s.notes,
    checked:s.checked,topics:s.topics,from:s.from,assisted:s.assisted,predictionRef:s.predictionRef??null};
}
export function publicOK(s){
  if(!shape(s,['caseId','p','side','request','time','stage','view'])||!paramOK(s.caseId,s.p)
    ||!(['concert','handoff'].includes(s.caseId)?['A','B','C']:['A','B']).includes(s.side)||!int(s.time,0,120000)||!['architecture','trace','flow'].includes(s.view)
    ||typeof s.request!=='string'||!/^F[12]-\d{4}$/.test(s.request)
    ||s.stage!==null&&!int(s.stage,0,15)) return false;
  return calculate(s.caseId,s.p).rows.some(r=>r.id===s.request);
}
function privateOK(s) {
  const keys=Object.keys(base('concert'));
  if(object(s)&&!key(s,'predictionRef')) keys.splice(keys.indexOf('predictionRef'),1);
  return shape(s,keys)&&publicOK(publicState(s))&&pred(s.prediction)&&pred(s.choice)
    &&text(s.reason,600)&&text(s.notes,600)&&typeof s.checked==='boolean'&&typeof s.assisted==='boolean'
    &&Array.isArray(s.topics)&&s.topics.length<=5&&s.topics.every(topicOK)
    &&(s.from===null||hasId(s.from))&&(s.predictionRef==null||hasId(s.predictionRef));
}
const eventLink=d=>d.parentEvent==null||hasId(d.parentEvent);
const edgeShape=(d,keys)=>shape(d,object(d)&&key(d,'parentEvent')?[...keys,'parentEvent']:keys)&&eventLink(d);
function valid(r){
  if(!shape(r,['id','at','kind','data'])||!hasId(r.id)||!int(r.at,0,8640000000000000)) return false;
  const d=r.data;
  switch(r.kind){
    case 'daily-attempt':
      return validDailyAttempt(d);
    case 'review':
      return validReview(d);
    case 'index-view':
    case 'index-pin':
      return shape(d,['question','origin','topic','parentEvent','attempt'])&&hasQuestion(d.question)
        &&(d.origin===null||publicOK(d.origin))&&(d.topic===null||topicOK(d.topic))
        &&eventLink(d)&&(d.attempt===null||hasId(d.attempt));
    case 'prediction':
      return privateOK(d)&&d.prediction!==''&&Boolean(d.reason.trim());
    case 'decision':
      return privateOK(d)&&d.choice!==''&&Boolean(d.notes.trim());
    case 'topic':
      return edgeShape(d,['id','origin','parent','attempt'])&&topicOK(d.id)&&(d.origin===null||publicOK(d.origin))
        &&(d.parent===null||topicOK(d.parent))&&(d.attempt===null||hasId(d.attempt));
    case 'question':
      return edgeShape(d,['text','origin','parent','targetType','target','attempt'])&&text(d.text,240)&&Boolean(d.text.trim())
        &&publicOK(d.origin)&&(d.parent===null||topicOK(d.parent))
        &&(d.targetType==='case'?caseOK(d.target):d.targetType==='principle'&&topicOK(d.target))
        &&(d.attempt===null||hasId(d.attempt));
    case 'transfer':
      return edgeShape(d,['id','origin','target','attempt'])&&topicOK(d.id)&&publicOK(d.origin)&&caseOK(d.target)
        &&(d.attempt===null||hasId(d.attempt));
    default: return false;
  }
}
const ordered=rows=>rows.sort((a,b)=>a.at-b.at||a.id.localeCompare(b.id));
export function records(store=localStorage){
  const out=[];
  for(let i=0;i<store.length;i++){
    const k=store.key(i);
    if(!k?.startsWith(prefix)) continue;
    try {
      const r=JSON.parse(store.getItem(k));
      if(r&&prefix+r.id===k) out.push(r);
    } catch { /* An unrelated local entry could be malformed. */ }
  }
  return ordered(out);
}
let latestTimestamp=0;
export function append(kind,data,store=localStorage){
  const at=Math.max(Date.now(),latestTimestamp+1);
  const r={id:newId(),at,kind,data:structuredClone(data)};
  if(!valid(r)) throw new Error('기록에 필요한 항목을 확인하세요.');
  store.setItem(prefix+r.id,JSON.stringify(r));
  latestTimestamp=at;
  return r;
}
export function parseArchive(raw){
  if(typeof raw!=='string'||raw.length>2_000_000) throw new Error('JSON 파일은 2MB까지 가져올 수 있어요.');
  let value;
  try{ value=JSON.parse(raw); }catch{ throw new Error('JSON 파일을 읽을 수 없어요.'); }
  if(!shape(value,['format','records'])||value.format!==schema||!Array.isArray(value.records)||value.records.length>1200)
    throw new Error('Orbit 기록 형식인지 확인하세요. 한 번에 1,200건까지 가져올 수 있어요.');
  const seen=new Set();
  for(const r of value.records){
    if(!valid(r)||seen.has(r.id)) throw new Error('잘못된 항목이나 중복 ID가 있어요. 가져오기를 취소했습니다.');
    seen.add(r.id);
  }
  return value.records;
}
const canonical=v=>Array.isArray(v)?v.map(canonical):object(v)
  ?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
export function mergeArchive(raw,store=localStorage){
  const incoming=parseArchive(raw);
  const fresh=incoming.filter(r=>{
    const existing=store.getItem(prefix+r.id);
    if(existing===null) return true;
    if(JSON.stringify(canonical(JSON.parse(existing)))!==JSON.stringify(canonical(r)))
      throw new Error('같은 ID에 다른 내용이 있어요. 가져오기를 취소했습니다.');
    return false;
  });
  const written=[];
  try {
    for(const r of fresh){
      const name=prefix+r.id;
      store.setItem(name,JSON.stringify(r));
      written.push(name);
    }
  } catch {
    for(const k of written) store.removeItem(k);
    throw new Error('브라우저 저장 공간이 부족해 가져오기를 취소했습니다.');
  }
  return fresh.length;
}
export function archive(store){ return JSON.stringify({format:schema,records:records(store)},null,2); }
export function evidence(s){
  const result=calculate(s.caseId,s.p);
  return Object.fromEntries(['A','B'].map(side=>[side,[metric(result[side],1),metric(result[side],0)]]));
}
