import test from 'node:test';import assert from 'node:assert/strict';
process.env.AI_KEY='';process.env.AI2_ENABLE='0';globalThis.fetch=()=>{throw Error('Network blocked')};
const {answer}=await import('./ai.js');
const rows=Array.from({length:13},(_,i)=>({game:1,innings:1,battingTeam:'AUS',seq:i+1,over:1+Math.floor(i/6),overEnd:i%6===5,legalBall:true,legal:i+1,overs:Math.floor((i+1)/6)+'.'+((i+1)%6),batter:'Reed',bowler:'Smith',batRuns:[0,6,7,12].includes(i)?6:0,wicket:i===3,wickets:i>=3?1:0,runs:6*[0,6,7,12].filter(n=>n<=i).length}));
for(const [q,n,re] of [['How many wickets remaining?',13,/9 wickets/],['How many sixes in the last over?',13,/2 sixes/],['Sixes this over?',13,/1 six\./],['Sixes in the previous over?',12,/2 sixes/],['Wickets remaining?',3,/10 wickets/]]) test(q,async()=>assert.match(await answer(q,rows.slice(0,n)),re));
const data=rows.map(x=>({...x,added:x.batRuns}));
for(const [q,re] of [['How many wickets have fallen this over?',/0 wickets/],['How many sixes in the last two overs?',/3 sixes/],['How many runs in the last two completed overs?',/18 runs/],['How many balls left this over?',/5 balls/]]) test(q,async()=>assert.match(await answer(q,data),re));
