import test from 'node:test';import assert from 'node:assert/strict';
process.env.AI_KEY='mock';process.env.AI_URL='https://mock.invalid';process.env.AI_MODEL='mock';process.env.AI2_ENABLE='0';let calls=0,reply;globalThis.fetch=async()=>{calls++;return Response.json({choices:[{message:{content:reply}}]})};
const {answer}=await import('./ai.js');
const rows=Array.from({length:13},(_,i)=>({game:1,innings:1,battingTeam:'AUS',seq:i+1,over:1+Math.floor(i/6),overEnd:i%6===5,legalBall:true,legal:i+1,overs:Math.floor((i+1)/6)+'.'+((i+1)%6),batter:i<4?'Reed':'Jones',bowler:'Smith',batRuns:[0,6,7,12].includes(i)?6:0,wicket:i===3,wickets:i>=3?1:0,runs:6*[0,6,7,12].filter(n=>n<=i).length}));
const h=rows.map(x=>({...x,added:x.batRuns}));
const q='Who is the leading run getter?';
for(const [label,response] of Object.entries({network:()=>{throw new TypeError('offline')},timeout:()=>{throw new DOMException('timeout','TimeoutError')},badJSON:()=>new Response('{'),empty:()=>Response.json({choices:[]}),server:()=>new Response('',{status:503}),auth:()=>new Response('',{status:401}),limit:()=>new Response('',{status:429,headers:{'retry-after':'60'}})}))test(label,async()=>{
 const api=await import('./ai.js?case='+label);let count=0;globalThis.fetch=async()=>{count++;return response()};assert.match(await api.answer(q,h),/can.t verify/);assert.equal(count,1);if(['auth','limit'].includes(label)){assert.match(await api.answer(q,h),/can.t verify/);assert.equal(count,1)}assert.match(await api.answer('Wickets remaining?',h),/\b9 wickets/);assert.equal(count,1)
});
