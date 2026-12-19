import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {get} from 'node:http';
import {review} from '../load-review.mjs';

const origin=process.env.ORBIT_ORIGIN??'http://127.0.0.1:56249';
const evidence=process.env.ORBIT_EVIDENCE??'review-live-evidence';
await mkdir(evidence,{recursive:true});
const ask={scenario:'midnight',offset:0,mine:'shared',evidence:null,previous:null};
const challenge={...ask,offset:1,evidence:'F2-0007',previous:'priority'};
const originalChallenge={...ask,evidence:'F2-0007',previous:'shared'};
const status=await fetch(origin+'/api/review/status').then(res=>res.json());
assert.equal(status.available,true);
const headers={'content-type':'application/json','x-orbit-session':status.token,origin};
const post=(data,overrides={},signal)=>fetch(origin+'/api/review',{method:'POST',
  headers:{...headers,...overrides},body:JSON.stringify(data),signal});
const reject=async(data,overrides,code)=>assert.equal((await post(data,overrides)).status,code);
await reject(ask,{origin:'https://example.invalid'},403);
const wrongHost=await new Promise((resolve,reject)=>{
  get(origin+'/api/review/status',{headers:{host:'example.invalid'}},response=>{
    response.resume();resolve(response.statusCode);
  }).on('error',reject);
});
assert.equal(wrongHost,403);
await reject(ask,{'x-orbit-session':'invalid'},403);
await reject({...ask,history:'unsupported'}, {},400);
await reject({...ask,history:'z'.repeat(800)}, {},400);
await reject({...ask,evidence:'F2-0007'}, {},400);

const controller=new AbortController();
const cancelled=post(ask,{},controller.signal);
await new Promise(resolve=>setTimeout(resolve,150));
assert.equal((await post(ask)).status,429);
controller.abort();
await assert.rejects(cancelled,{name:'AbortError'});
await new Promise(resolve=>setTimeout(resolve,500));

for (const [name,query] of [['live-proposal',ask],['live-challenge',challenge],
  ['live-shared-challenge-1',originalChallenge],['live-shared-challenge-2',originalChallenge],
  ['live-coverage-proposal',{...ask,scenario:'closing',offset:1,mine:'hold1'}]]) {
  const start=performance.now();
  const response=await post(query);
  const durationMs=Math.round(performance.now()-start);
  const body=await response.json();
  assert.equal(response.status,200,JSON.stringify(body));
  assert.equal(review.validProposal(body.proposal),true);
  await writeFile(join(evidence,name+'.json'),JSON.stringify({capturedAt:new Date().toISOString(),provider:'Apple Foundation Models (on-device)',
    query,status:response.status,durationMs,proposal:body.proposal},null,2)+'\n');
  await writeFile(join(evidence,name+'-prompt.txt'),review.makePrompt(query)+'\n');
  console.log(name+' '+response.status+' ('+durationMs+'ms)');
}
console.log('Foreign Origin, wrong Host or session, free text, oversized body, invalid evidence, duplicate call and cancellation checked.');
