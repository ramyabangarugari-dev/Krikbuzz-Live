import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import worker,{Coordinator} from '../worker.mjs'
import {commentaryBatch,groundedAsk,inningsReport} from '../cloud-ai.mjs'
import {advance} from '../clock.mjs'
const db=new DatabaseSync(':memory:')
let now=Date.now(),alarm=null,calls=[]
const clock=Date.now;Date.now=()=>now
const messages=[]
const ctx={getWebSockets:()=>[{send:x=>messages.push(JSON.parse(x))}],storage:{getAlarm:()=>alarm,setAlarm:v=>alarm=v,sql:{exec:(q,...p)=>({toArray:()=>db.prepare(q).all(...p)})},transactionSync(fn){db.exec('BEGIN');try{const out=fn();db.exec('COMMIT');return out}catch(e){db.exec('ROLLBACK');throw e}}}}
const AI={run:async(_,input)=>{
 const prompt=input.messages[0].content
 calls.push(prompt)
 if(prompt.startsWith('Moderate'))return {response:/insult/i.test(input.messages[1].content)?'BLOCK':'ALLOW'}
 if(prompt.startsWith('For each'))return {response:JSON.stringify(JSON.parse(input.messages[1].content).map((_,i)=>['[B] bowls to [A]: [E].','[A] faces [B]: [E].','[E] — [B] to [A].'][i%3]))}
 if(prompt.startsWith('Select three'))return {response:'[0,1,2]'}
 return {response:'top'}
}}
const env={AI,ADMIN_BOOTSTRAP:'test-operator-credential-not-for-production',KEEP_LIVE:'true',AI_BATCH_GROUPS:'2'}
let coordinator=new Coordinator(ctx,env)
env.ROOMS={idFromName:x=>x,get:()=>({fetch:r=>coordinator.fetch(r)})}
const request=async(path,body,token,headers={})=>{
 const r=await worker.fetch(new Request('https://test.invalid/api/'+path,{method:body===undefined?'GET':'POST',headers:{...(body===undefined?{}:{'content-type':'application/json'}),...(token?{authorization:'Bearer '+token}:{}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})}),env)
 return {status:r.status,body:await r.json(),headers:r.headers}
}
try{
 assert.equal((await request('health')).body.status,'ok')
 assert(alarm)
 const signup=await request('auth/signup',{email:'fan@example.test',password:'Test!987',name:'Test Fan',role:'admin'})
 assert.equal(signup.status,200)
 assert.equal(signup.body.user.role,'fan')
 assert.match(signup.body.token,/^[a-f0-9-]{72}$/)
 assert(signup.headers.get('set-cookie').includes('HttpOnly'))
 const {token}=signup.body
 assert.equal((await request('auth/me',undefined,token)).body.user.name,'Test Fan')
 assert.equal((await request('auth/login',{email:'fan@example.test',password:'Wrong!987'})).status,401)
 const login=await request('auth/login',{email:'fan@example.test',password:'Test!987'})
 assert.equal(login.status,200)
 const signed=login.body.token
 assert.equal((await request('auth/signup',{email:'fan@example.test',password:'Test!987',name:'Duplicate'})).status,409)
 assert.equal((await request('auth/signup',{handle:'bad space',password:'Test!987',name:'Bad'})).status,400)
 assert.equal((await request('matches/demo/simulate',{},signed,{'x-kb-admin':'1'})).status,403)
 assert.equal((await request('admin/promote',{identifier:'fan@example.test'},signed)).status,403)
 console.log('PASS email and Bearer contract, password validation, duplicate rejection, role spoof protection')
 // The free fan game uses points only, never money or prizes.
 const round=(await request('matches/demo/arena',undefined,signed)).body.next
 const entry={innings:round.innings,over:round.over,bucket:'0-5'}
 assert.equal((await request('matches/demo/predictions',entry,signed)).status,200)
 assert.equal((await request('matches/demo/predictions',entry,signed)).status,409)
 assert.equal((await request('matches/cape/vote',{game:1,team:'ENG'},signed)).status,200)
 assert.equal((await request('matches/oval/vote',{game:1,team:'NZ'},signed)).status,200)
 assert.equal((await request('matches/cape/vote',{game:1,team:'AUS'},signed)).status,409)
 now+=2900*15
 while(coordinator.sync()){}
 assert.equal((await request('matches/demo/predictions',entry,signed)).status,409)
 assert.equal((await request('matches/demo/leaderboard')).body.leaderboard.length,1)
 assert.equal((await request('matches/cape/leaderboard')).body.leaderboard.length,0)
 console.log('PASS exact prediction body, duplicate and stale rejection, scoring and room isolation')
 assert.equal((await request('matches/demo/chat',{text:'Nice shot'})).status,401)
 assert.equal((await request('matches/demo/chat',{text:'You idiot'},signed)).status,422)
 assert.equal((await request('matches/demo/chat',{text:'insult'},signed)).status,422)
 for(let i=0;i<3;i++)assert.equal((await request('matches/demo/chat',{text:'Good cricket'},signed)).status,200)
 assert.equal((await request('matches/demo/chat',{text:'Sixth message'},signed)).status,429)
 assert.equal((await request('matches/demo/chat')).body.messages.length,3)
 assert.equal((await request('matches/cape/chat')).body.messages.length,0)
 assert(messages.some(m=>m.type==='chat'))
 console.log('PASS Bearer chat, realtime publication, HTTP 422 moderation and five-attempt rate limit')
 assert.equal((await request('admin/promote',{identifier:'fan@example.test'},null,{'x-admin-key':env.ADMIN_BOOTSTRAP})).status,200)
 assert.equal((await request('auth/me',undefined,signed)).body,null)
 const admin=(await request('auth/login',{email:'fan@example.test',password:'Test!987'})).body
 assert.equal(admin.user.role,'admin')
 now+=2900
 assert.equal((await request('matches/demo/simulate',{},admin.token)).status,200)
 assert.equal((await request('matches/demo/simulate',{},null)).status,403)
 assert.equal((await request('auth/logout',{},admin.token)).status,200)
 assert.equal((await request('auth/me',undefined,admin.token)).body,null)
 assert.equal((await request('matches/demo/ask',{question:'current batter'},null,{Origin:'https://other.invalid'})).status,403)
 console.log('PASS operator-only promotion, server roles, session revocation and origin restriction')
 await coordinator.work()
 const count=db.prepare('SELECT coalesce(sum(last-first+1),0) n FROM ai_batches').get().n
 assert(count>=2)
 const events=messages.filter(x=>x.type==='commentary')
 assert(events.length>=6&&events.every(x=>x.ai&&x.line))
 const replay=(await request('matches/demo/balls?since=0')).body
 assert(replay.commentary.length>=2)
 const good=await request('matches/demo/ask',{question:'current batter'})
 assert.match(good.body.answer,/on strike|ended/)
 const refusal=await request('matches/demo/ask',{question:'Who will win tomorrow?'})
 assert.match(refusal.body.answer,/can.t verify/)
 const invalid=await commentaryBatch({AI:{run:async()=>({response:'["X"]'})}},null,[replay.balls[0]])
 assert.equal(invalid,null)
 let checkpoint={start:now,seed:'summary-test',seq:0,latest:undefined},rows=[]
 while(!rows.at(-1)?.inningsEnd){
  const out=advance(checkpoint,checkpoint.start+checkpoint.seq*2900);checkpoint=out.state
  rows.push(...out.groups.map(g=>g.demo))
 }
 const report=await inningsReport(env,null,rows)
 assert.equal(report.ranked,true);assert.equal(report.highlights.length,3)
 assert(report.highlights.every(h=>rows.some(b=>b.seq===h.seq&&b.commentary===h.line)))
 const fallback=await inningsReport({AI:{run:async()=>({response:'[99,99,99]'})}},null,rows)
 assert.equal(fallback.ranked,false);assert.equal(fallback.highlights.length,3)
 const query=await groundedAsk(env,null,'Who is setting the pace with the bat?',rows)
 assert(query&&!query.includes('undefined'))
 console.log('PASS per-event AI batch, persisted commentary, validated highlights, grounded Ask and invalid-output fallback')
 coordinator=new Coordinator(ctx,env)
 assert.equal((await request('matches/demo/balls?since=0')).body.balls[0].seq,1)
 assert.equal((await request('matches/demo/push')).status,200)
 console.log('PASS durable restart and push capability endpoint')
}finally{Date.now=clock;db.close()}
