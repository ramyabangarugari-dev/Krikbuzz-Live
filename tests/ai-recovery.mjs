import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import worker,{Coordinator} from '../worker.mjs'
import {commentaryBatch,initAI} from '../cloud-ai.mjs'
import {deliver} from '../engine.js'
const db=new DatabaseSync(':memory:')
const sql=(q,...p)=>db.prepare(q).all(...p)
initAI(sql)
const balls=Array.from({length:3},(_,i)=>({...deliver(null,i+1),seq:i+1,matchId:'demo'}))
const env={AI:{run:async()=>({response:'1: [B] to [A]: [E].\n2: invented facts\n3: [A] faces [B]: [E].'})},KEEP_LIVE:'true',AI_BATCH_GROUPS:'3',ADMIN_BOOTSTRAP:'test-only'}
const partial=await commentaryBatch(env,sql,balls)
assert.deepEqual(partial.map(b=>b.seq),[1,3])
assert(partial.every(b=>b.ai&&b.line))
const object=await commentaryBatch({AI:{run:async()=>({response:{lines:['[B] to [A]: [E].','[A] faces [B]: [E].','[E] — [B] to [A].']}})}},sql,balls)
assert.equal(object.length,3)
assert.equal(await commentaryBatch({AI:{run:async()=>({response:'1: invented text'})}},sql,balls),null)
assert(sql("SELECT * FROM ai_outcomes WHERE outcome='invalid_output'").length)
console.log('PASS partial indexed response, structured response, factual validation and outcome diagnostics')
let now=Date.now()
const clock=Date.now;Date.now=()=>now
const ctx={getWebSockets:()=>[],storage:{getAlarm:()=>null,setAlarm:()=>{},sql:{exec:(q,...p)=>({toArray:()=>sql(q,...p)})},transactionSync(fn){db.exec('BEGIN');try{const v=fn();db.exec('COMMIT');return v}catch(e){db.exec('ROLLBACK');throw e}}}}
try{
 const c=new Coordinator(ctx,{...env,AI:{run:async(_,input)=>({response:JSON.stringify(JSON.parse(input.messages[1].content).map(()=> '[B] to [A]: [E].'))})}})
 c.sync()
 now+=2900*100
 while(c.sync()){}
 const head=c.head().seq
 assert(head>=101)
 await c.work()
 const near=sql('SELECT first,last FROM ai_batches')[0]
 assert(near.first>=head-5&&near.last<=head)
 assert(!sql('SELECT last FROM ai_progress WHERE id=1').length)
 await c.work()
 await c.work()
 // No overlapping ranges, and backfill remains retained.
 const ranges=sql('SELECT first,last FROM ai_batches ORDER BY first')
 assert(ranges[0].first===1&&ranges.at(-1).last<=head)
 assert.equal(sql('SELECT count(*) n FROM ticks')[0].n,head)
 for(let i=1;i<ranges.length;i++)assert(ranges[i-1].last<ranges[i].first)
 const bound={ROOMS:{idFromName:x=>x,get:()=>({fetch:r=>c.fetch(r)})},ADMIN_BOOTSTRAP:'test-only'}
 const req=async(path,body,token,key)=>{const r=await worker.fetch(new Request('https://test.invalid/api/'+path,{method:body===undefined?'GET':'POST',headers:{...(token?{authorization:'Bearer '+token}:{}),...(key?{'x-admin-key':key}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})}),bound);return {status:r.status,body:await r.json()}}
 await req('auth/signup',{handle:'audit',name:'Audit Fan',password:'Audit!789'})
 assert.equal((await req('admin/promote',{identifier:'audit'},null,bound.ADMIN_BOOTSTRAP)).status,200)
 const admin=await req('auth/login',{handle:'audit',password:'Audit!789'})
 const st=await req('admin/status',undefined,admin.body.token)
 assert.equal(st.status,200)
 assert(st.body.aiRecordsEnriched>=18&&st.body.aiLatest>=near.last)
 assert(st.body.aiOutcomes.some(x=>x.outcome==='accepted'))
 assert(st.body.aiPending>0)
 console.log('PASS recent-first enrichment, non-overlapping historical backfill, exact retained history and admin counters')
}finally{Date.now=clock;db.close()}
