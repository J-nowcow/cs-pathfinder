import {grid,keys,unit,format,evidence,verifyTiming,type DesignKey} from './timing'
import {check,integer} from '../lab/spec'
import {execute} from '../lab/file'
import {snapshot,indexRun} from '../lab/index'

export function timingCommand([cmd,design,pay,arrival,limit,...rest]:string[]){
 if(cmd==='--grid'){
  check(design===undefined||design==='--points'&&!pay,'--grid [--points]')
  const grids=[false,true].flatMap(strict=>keys.map(key=>{
   const {points,...summary}=grid(key,strict)
   return design?{...summary,points}:summary
  }))
  return {format,ticksPerMs:unit,grids}
 }
 check(keys.includes(design as DesignKey)&&/^\d+$/.test(pay)&&/^\d+$/.test(arrival)&&['1','100'].includes(limit)&&!rest.length,'--timing one|queue|two PAY_TICKS ARRIVAL_TICKS SETTLEMENT_DEADLINE_MS')
 return evidence({pay:+pay,arrival:+arrival,design:design as DesignKey,strict:limit==='1'})
}
export async function timingReplay(raw:string,mode?:string,id?:string){
 const f=await verifyTiming(raw)
 check([undefined,'--json','--trace','--at'].includes(mode),'Timing evidence supports --json, --trace and --at (integer 0.1 ms ticks).')
 const s=await execute(f.input,f.view)
 const i=s.rows.findIndex(r=>r.id===(mode==='--trace'?id:s.view.id))
 check(i>=0,'Unknown request ID')
 function result(side:'A'|'B'){
  const r=s[side]!
  if(mode==='--at'){
    check(id && /^\d+$/.test(id),'Expected integer ticks.')
    integer(+id,0,Math.max(s.A.end,s.B!.end),'time (0.1ms ticks)')
    const x=snapshot(indexRun(r,s.input[side]!,s.input.transit),+id,r.traces[i])
    return {time:+id,id:s.view.id,...x,pools:Object.fromEntries(x.pools)}
  }
  if(mode==='--trace')return r.traces[i]
  if(mode==='--json')return r
  return {totals:r.totals,flows:r.flows,end:r.end}
 }
 return {verified:true,format,ticksPerMs:unit,trial:f.trial,hashes:f.hashes,view:f.view,A:result('A'),B:result('B')}
}
