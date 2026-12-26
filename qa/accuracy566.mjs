import test from 'node:test';import assert from 'node:assert/strict';
process.env.AI_KEY='';process.env.AI2_ENABLE='0';let calls=0;globalThis.fetch=()=>{calls++;throw Error('Network blocked')};
const {answer}=await import('./ai.js');
const rows=Array.from({length:13},(_,i)=>({game:1,innings:1,battingTeam:'AUS',seq:i+1,over:1+Math.floor(i/6),overEnd:i%6===5,legalBall:true,legal:i+1,overs:Math.floor((i+1)/6)+'.'+((i+1)%6),batter:i<4?'Reed':'Jones',bowler:'Smith',batRuns:[0,6,7,12].includes(i)?6:0,wicket:i===3,wickets:i>=3?1:0,runs:6*[0,6,7,12].filter(n=>n<=i).length}));
const h=rows.map(x=>({...x,added:x.batRuns}));
for(const [q,r] of [['Runs in the last over by Jones?',/Jones scored 12 runs/],['Sixes in the last completed over by Reed?',/can.t verify/],['How many sixes did Jones hit in the previous over?',/Jones · 2 sixes/],['Runs in the last over by Jon?',/can.t verify/]])test(q,async()=>{assert.match(await answer(q,h),r);assert.equal(calls,0)})
for(const key of ['legal','legalBall','wicket'])test('missing current '+key,async()=>{assert.match(await answer('How many wickets fell this over?',h.map(x=>x.seq===13?{...x,[key]:undefined}:x)),/can.t verify/);assert.equal(calls,0)})
