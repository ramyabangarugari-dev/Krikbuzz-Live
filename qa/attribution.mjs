import test from 'node:test';import assert from 'node:assert/strict';
process.env.AI_KEY='';process.env.AI2_ENABLE='0';let calls=0;globalThis.fetch=()=>{calls++;throw Error('Network blocked')};
const {answer}=await import('./ai.js');
const rows=Array.from({length:13},(_,i)=>({game:1,innings:1,battingTeam:'AUS',seq:i+1,over:1+Math.floor(i/6),overEnd:i%6===5,legalBall:true,legal:i+1,overs:Math.floor((i+1)/6)+'.'+((i+1)%6),batter:i<4?'Reed':'Jones',bowler:'Smith',batRuns:[0,6,7,12].includes(i)?6:0,wicket:i===3,wickets:i>=3?1:0,runs:6*[0,6,7,12].filter(n=>n<=i).length}));
const h=rows.map(x=>({...x,added:x.batRuns}));
const q='Runs in the last over by Jones?';
for(const [label,patch,question,expected] of [
 ['replacement batter excluded',{batter:'Lee'},q,/Jones scored 6 runs/],
 ['missing batter', {batter:undefined},q,/can.t verify/],
 ['missing bat runs',{batRuns:undefined},q,/can.t verify/],
 ['missing six value',{batRuns:null},'Sixes in the last over by Jones?',/can.t verify/],
 ['case collision',{batter:'JONES'},'Runs in the last two overs by Jones?',/can.t verify/],
 ['case insensitive query',{},'Runs in the last over by JONES?',/Jones scored 12 runs/],
 ['similar surname',{batter:'Joneson'},q,/Jones scored 6 runs/]
])test(label,async()=>{const data=h.map(x=>x.seq===8?{...x,...patch}:x);assert.match(await answer(question,data),expected);assert.equal(calls,0)})
