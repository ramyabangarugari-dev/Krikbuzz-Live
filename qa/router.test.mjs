import test from 'node:test'
import assert from 'node:assert/strict'
const env=process.env
let serial=0
async function setup(fn,batch=true,n=4){
 for(const [i,p] of ['AI','AI2','AI3','AI4'].entries()){
   env[p+'_ENABLE']=i<n?'1':'0'
   env[p+'_URL']='https://slot'+i+'.invalid'
   env[p+'_KEY']='privateMock'+i
   env[p+'_MODEL']='mock'
 }
 env.AI_BATCH_ENABLE=batch?'1':'0'
 globalThis.fetch=async(url,opt)=>fn(+url[12],JSON.parse(JSON.parse(opt.body).messages[1].content),opt)
 return import('./ai.js?test='+serial++)
}
const ball=i=>({game:1,innings:1,seq:2,batter:'B'+i,bowler:'S',commentary:'delivery · event'+i})
const reply=content=>Response.json({choices:[{message:{content}}]})
const answer=items=>reply(JSON.stringify(items.map(({id})=>({id,style:id%2?'b':'a'})).reverse()))
const call=(api,i)=>api.comment(ball(i),true,'room'+i)
test('six simultaneous rooms, equal seq, reversed output',async()=>{
 const api=await setup((i,data)=>answer(data))
 const lines=await Promise.all(Array.from({length:6},(_,i)=>call(api,i)))
 lines.forEach((line,i)=>assert.equal(line,i%2?'S bowls to B'+i+' - event'+i+'!':'B'+i+' faces S - event'+i+'!'))
 assert.equal(api.providerStatus().requests,1)
 assert.equal(api.providerStatus().batch.pending,0)
})
test('single job flushes without waiting for other rooms, duplicate joined',async()=>{
 const a=await setup(()=>reply('action'))
 await Promise.all([call(a,1),call(a,1)])
 assert.equal(a.providerStatus().batch.joined,1)
 assert.equal(a.providerStatus().requests,1)
})
test('duplicate IDs, missing and fake IDs fail individually',async()=>{
 const a=await setup(()=>reply('[{"id":1,"style":"a"},{"id":0,"style":"b"},{"id":0,"style":"b"},{"id":7,"style":"a"}]'))
 const r=await Promise.allSettled([0,1,2].map(i=>call(a,i)))
 assert.deepEqual(r.map(x=>x.status),['rejected','fulfilled','rejected'])
 assert.match(r[1].value,/event1/)
})
test('four slots, authentication failure, rate limit, invalid answer, valid last choice',async()=>{
 const a=await setup(i=>[new Response(null,{status:401}),new Response(null,{status:429,headers:{'Retry-After':'60'}}),reply('999'),reply('action')][i],false)
 await call(a,0);await call(a,1)
 const s=a.providerStatus()
 assert.deepEqual(s.providers.map(x=>x.calls),[1,1,2,2])
 assert.equal(s.providers[0].disabled,true)
 assert.ok(s.providers[1].cooldownMs>0)
 assert.ok(!JSON.stringify(s).includes('privateMock'))
})
test('chat and questions never fail over',async()=>{
 const a=await setup(()=>new Response(null,{status:503}))
 assert.equal(await a.checkChat('nice shot'),null)
 assert.equal(await a.model('Classify',{text:'private'}),'')
 assert.deepEqual(a.providerStatus().providers.map(x=>x.calls),[2,0,0,0])
})
test('provider timeout leaves budget for second slot',async()=>{
 const a=await setup((i,d,opt)=>i?reply('action'):new Promise((_,reject)=>opt.signal.addEventListener('abort',()=>reject(opt.signal.reason))),false)
 const keep=setTimeout(()=>{},5000)
 try{await call(a,0);assert.equal(a.providerStatus().providers[0].last,'timeout')}finally{clearTimeout(keep)}
})
test('only one recovery probe after cooldown',async()=>{
 let now=Date.now(),clock=Date.now
 const a=await setup(i=>i===0&&now===start?new Response(null,{status:429,headers:{'Retry-After':'1'}}):reply('action'),false)
 const start=now
 try{Date.now=()=>now;await call(a,1);now+=1100;await Promise.all([call(a,2),call(a,3)])
 assert.deepEqual(a.providerStatus().providers.map(x=>x.calls),[2,2,0,0])}finally{Date.now=clock}
})
test('malformed batch retried on next slot',async()=>{
 const a=await setup((i,d)=>i?answer(d):reply('garbage'))
 await Promise.all([call(a,1),call(a,2)])
 assert.equal(a.providerStatus().requests,2)
})
test('queue cap and cleanup',async()=>{
 const a=await setup((i,d)=>answer(d))
 const r=await Promise.allSettled(Array.from({length:37},(_,i)=>call(a,i)))
 assert.equal(r.filter(x=>x.status==='fulfilled').length,36)
 assert.equal(a.providerStatus().batch.overflow,1)
 assert.equal(a.providerStatus().batch.pending,0)
})
test('no batching without opt in',async()=>{
 const a=await setup(()=>reply('action'),false,1)
 await Promise.all([call(a,1),call(a,2)])
 assert.equal(a.providerStatus().requests,2)
 assert.equal(a.providerStatus().providers.length,1)
})
