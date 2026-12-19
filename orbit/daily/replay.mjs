import { parseArgs } from 'node:util';
import { orbit } from './load.mjs';

const {cases,defaults,paramOK,calculate,metric,sweep,goal}=orbit;
const help='node replay.mjs [concert|database|cache|payment|handoff] [--count 4] [--capacity 2] [--deadline 1250] [--split 2] [--payments 6] [--payment-delay 1] [--sweep|--trace]';
try {
  const {values,positionals}=parseArgs({allowPositionals:true,options:{
    count:{type:'string'},capacity:{type:'string'},deadline:{type:'string'},split:{type:'string'},payments:{type:'string'},
    'payment-delay':{type:'string'},trace:{type:'boolean'},sweep:{type:'boolean'},help:{type:'boolean',short:'h'},
  }});
  const [id='concert']=positionals;
  if(values.help) console.log(help);
  else {
    if(positionals.length>1||!Object.hasOwn(cases,id)) throw new Error('Unknown case.');
    if(values.trace&&values.sweep) throw new Error('Select --trace or --sweep.');
    const p=defaults(id);
    for(const key of ['count','capacity','deadline','split','payments']){
      if(values[key]===undefined) continue;
      if(!Object.hasOwn(p,key)||!/^\d+$/.test(values[key])) throw new Error('Invalid --'+key+' value.');
      p[key]=Number(values[key]);
    }
    if(values['payment-delay']!==undefined){
      if(id!=='handoff'||values['payment-delay']!=='1') throw new Error('Invalid --payment-delay value.');
      p.payDelay=1;
    }
    if(!paramOK(id,p)) throw new Error('A condition is outside the model range.');
    const r=calculate(id,p);
    const sides=Object.fromEntries(Object.entries(r).filter(([k])=>['A','B','C'].includes(k)));
    const summary=Object.fromEntries(Object.entries(sides).map(([k,rows])=>[k,{
      background:metric(rows,0),focus:metric(rows,1),...(id==='concert'||id==='handoff'?{goal:goal(id,rows)}:{}),
    }]));
    const value={units:'ms',conditions:p,...values.trace?r:values.sweep?{samples:sweep(id,p)}:{summary}};
    console.log(JSON.stringify(value,null,2));
  }
} catch(err) {
  console.error(err.message+'\n'+help);
  process.exitCode=2;
}
