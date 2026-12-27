import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import worker,{Coordinator} from '../worker.mjs'
import {commentaryBatch,renderGenerated,initAI,infer,moderate} from '../cloud-ai.mjs'
import {deliver} from '../engine.js'
const db=new DatabaseSync(':memory:')
const sql=(q,...p)=>db.prepare(q).all(...p)
initAI(sql)
const ball={...deliver(null,4),matchId:'demo'}
assert.equal(renderGenerated(ball,'[A] bowls to [B]: [E]'),null)
assert.equal(renderGenerated(ball,'[B] bowls to [A]: [E] 99 runs'),null)
assert.equal(renderGenerated(ball,'[B] to [A]: [E].').includes(ball.batter),true)
assert.match(renderGenerated(ball,'[b] to [a]: [e].'),new RegExp(ball.bowler))
let cloudCalls=0,externalCalls=0
const originalFetch=globalThis.fetch
try{
 const AI={run:async()=>{cloudCalls++;return {response:'["[B] to [A]: [E]."]'}}}
 const noBudget=await commentaryBatch({AI,CF_AI_NEURON_BUDGET:'0'},sql,[ball])
 assert.equal(noBudget,null);assert.equal(cloudCalls,0)
 const env={AI:{run:async()=>{cloudCalls++;return {response:'["invented"]'}}},AI_FALLBACK_KEY:'synthetic-not-a-secret',AI_FALLBACK_URL:'https://provider.invalid/api',AI_FALLBACK_MODEL:'mock-model',AI_EXTERNAL_TOKEN_BUDGET:'10000',AI_EXTERNAL_CALL_BUDGET:'2'}
 globalThis.fetch=async()=>{externalCalls++;return Response.json({choices:[{message:{content:'["[A] faces [B]: [E]."]'}}]})}
 const lines=await commentaryBatch(env,sql,[ball])
 assert.equal(lines[0].ai,true);assert(lines[0].line.includes(ball.batter)&&lines[0].line.includes(ball.bowler))
 assert.equal(cloudCalls,1);assert.equal(externalCalls,1)
 await commentaryBatch({...env,CF_AI_NEURON_BUDGET:'0'},sql,[ball])
 assert.equal(externalCalls,2)
 assert.equal(await commentaryBatch({...env,CF_AI_NEURON_BUDGET:'0'},sql,[ball]),null)
 assert.equal(externalCalls,2)
 assert.equal(await moderate({...env,CF_AI_NEURON_BUDGET:'0'},'Good match',sql),'')
 assert.equal(externalCalls,2)
 console.log('PASS AI grammar rejects invented data; invalid primary triggers secondary; quota reservations stop calls; chat fallback opt-in')
}finally{globalThis.fetch=originalFetch}
let now=Date.now(),alarm=null
const clock=Date.now;Date.now=()=>now
const ctx={getWebSockets:()=>[],storage:{getAlarm:()=>alarm,setAlarm:v=>alarm=v,sql:{exec:(q,...p)=>({toArray:()=>sql(q,...p)})},transactionSync(fn){db.exec('BEGIN');try{const v=fn();db.exec('COMMIT');return v}catch(e){db.exec('ROLLBACK');throw e}}}}
let c=new Coordinator(ctx,{})
const env={ROOMS:{idFromName:x=>x,get:()=>({fetch:r=>c.fetch(r)})}}
const request=async(path,body,token,ip='test-source')=>{
 const r=await worker.fetch(new Request('https://test.invalid/api/'+path,{method:body===undefined?'GET':'POST',headers:{'CF-Connecting-IP':ip,...(token?{authorization:'Bearer '+token}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})}),env)
 return {status:r.status,body:await r.json()}
}
try{
 const a=await request('auth/signup',{email:'secure@example.test',name:'Test Fan',password:'Secret!42'})
 assert.equal(a.status,200)
 const b=await request('auth/login',{email:'secure@example.test',password:'Secret!42'},null,'second-device')
 assert.equal(b.status,200);assert.notEqual(a.body.token,b.body.token)
 await request('auth/logout',{},a.body.token)
 assert.equal((await request('auth/me',undefined,a.body.token)).body,null)
 assert((await request('auth/me',undefined,b.body.token)).body.user)
 now+=3600001
 assert.equal((await request('auth/me',undefined,b.body.token)).body,null)
 // Invalid format is cheap and still consumes login attempts.
 for(let i=0;i<12;i++)assert.equal((await request('auth/login',{email:'bad space',password:'x'},null,'throttle-source')).status,400)
 c=new Coordinator(ctx,{})
 assert.equal((await request('auth/login',{email:'bad space',password:'x'},null,'throttle-source')).status,429)
 now+=60001
 assert.equal((await request('auth/login',{email:'bad space',password:'x'},null,'throttle-source')).status,400)
 console.log('PASS concurrent device sessions, individual logout, expiry and persistent login throttling after restart')
}finally{Date.now=clock;db.close()}
