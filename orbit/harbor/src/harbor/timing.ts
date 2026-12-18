// An explicit integer clock for the timing grid. Never serialize these
// raw engine ticks as a v1 file (v1 always means integer milliseconds).
import {run,type Result} from '../lab/engine'
import {check,fields,integer, type Input, type Side} from '../lab/spec'
import preset from '../../examples/collision.input.json'
import {execute,parse} from '../lab/file'
export type DesignKey='one'|'queue'|'two'
export const designs = {one:{slots:1,seats:0},queue:{slots:1,seats:1},two:{slots:2,seats:0}}
export const keys=Object.keys(designs) as DesignKey[]
export const unit=10
export type Trial={pay:number;arrival:number;strict:boolean;design:DesignKey}
export const defaultTrial:Trial={pay:20,arrival:30,strict:true,design:'queue'}
export function scaled(t:Trial):Input{
 fields(t,['pay','arrival','strict','design'],'검사 조건')
 integer(t.pay,10,30,'결제 처리 시간(0.1ms)')
 integer(t.arrival,20,40,'정산 도착 시각(0.1ms)')
 check(typeof t.strict==='boolean'&&keys.includes(t.design),'기한과 DB 설계를 확인하세요.')
 const input=structuredClone(preset) as Input
 input.transit*=unit
 for (const [i,f] of input.flows.entries()){
   f.start=i?t.arrival:f.start*unit
   f.interval*=unit
   f.deadline=i&&t.strict?unit:f.deadline*unit
 }
 input.A=structuredClone(input.B!)
 for (const [d,key] of [[input.A,'one'],[input.B!,t.design]] as const){
  for(const s of d.services){
    if(s.id==='pay') s.ms=t.pay
    else {
      s.ms*=unit
      s.slots=designs[key].slots
      s.limit=designs[key].seats
    }
  }
 }
 return input
}
export const firstFailure=(r:Result)=>r.traces.filter(x=>x.outcome!=='done').sort((a,b)=>a.end-b.end)[0]
export function grid(design:DesignKey,strict:boolean){
 const points=Array.from({length:21*21},(_,i)=>{
   const pay=10+i%21,arrival=20+Math.floor(i/21)
   const input=scaled({pay,arrival,design,strict})
   const r=run({...input,A:input.B!,B:null}).A
   const f=firstFailure(r)
   return {pay,arrival,done:r.totals.done,first:f?{id:f.id,at:f.end,outcome:f.outcome}:null}
 })
 const passed=points.filter(x=>!x.first).length
 return {design,strict,points,passed,total:points.length}
}
export type Grid=ReturnType<typeof grid>
export const format='orbit-harbor-timing/1'
export type Focus={side:Side;time:number;id:string}
export async function evidence(trial:Trial,view?:Focus){
 const input=scaled(trial)
 const r=await execute(input,view)
 const f=firstFailure(r.B!)??r.B!.traces.find(x=>x.flow===1)!
 return {format,ticksPerMs:unit,trial,input,arrivals:r.rows,hashes:r.hashes,view:view??{side:'B' as const,time:f.visits.at(-1)!.enter,id:f.id}}
}
function same(a:any,b:any):boolean{
 if(a===b) return true
 if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false
 const k=Object.keys(a)
 return k.length===Object.keys(b).length&&k.every(x=>Object.hasOwn(b,x)&&same(a[x],b[x]))
}
export async function verifyTiming(raw:string){
 const f=parse(raw)
 fields(f,['format','ticksPerMs','trial','input','arrivals','hashes','view'],'타이밍 파일')
 check(f.format===format&&f.ticksPerMs===unit,'타이밍 파일의 단위를 확인하세요.')
 fields(f.view,['side','id','time'],'재생 위치')
 const fresh=await evidence(f.trial,f.view)
 check(same(fresh,f),'실험 조건과 재현 기록이 다릅니다.')
 return fresh
}
