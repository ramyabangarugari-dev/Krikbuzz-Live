import test from 'node:test';import assert from 'node:assert/strict';
process.env.AI_KEY='mock';process.env.AI_URL='https://mock.invalid';process.env.AI_MODEL='mock';process.env.AI2_ENABLE='0';let calls=0,reply;globalThis.fetch=async()=>{calls++;return Response.json({choices:[{message:{content:reply}}]})};
const {answer}=await import('./ai.js');
const rows=Array.from({length:13},(_,i)=>({game:1,innings:1,battingTeam:'AUS',seq:i+1,over:1+Math.floor(i/6),overEnd:i%6===5,legalBall:true,legal:i+1,overs:Math.floor((i+1)/6)+'.'+((i+1)%6),batter:i<4?'Reed':'Jones',bowler:'Smith',batRuns:[0,6,7,12].includes(i)?6:0,wicket:i===3,wickets:i>=3?1:0,runs:6*[0,6,7,12].filter(n=>n<=i).length}));
const h=rows.map(x=>({...x,added:x.batRuns}));
for(const [q,n,r,re] of [['Wickets remaining?',0,'',/9 wickets/],['Sixes in the last two overs?',0,'',/3 six/],['Who is the leading run getter?',1,'top',/Jones/],['Who is the leading run getter?',1,'999 runs',/can.t verify/],['Who is the leading run getter?',1,'score',/can.t verify/],['Please?',0,'',/can.t verify/]])test(q+r,async()=>{reply=r;calls=0;const a=await answer(q,h);assert.match(a,re);assert.equal(calls,n)})
