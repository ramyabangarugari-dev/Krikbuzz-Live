import test from 'node:test';import assert from 'node:assert/strict';
process.env.AI_KEY='';process.env.AI2_ENABLE='0';let calls=0;globalThis.fetch=()=>{calls++;throw Error('Network blocked')};
const {answer}=await import('./ai.js');
const rows=Array.from({length:13},(_,i)=>({game:1,innings:1,battingTeam:'AUS',seq:i+1,over:1+Math.floor(i/6),overEnd:i%6===5,legalBall:true,legal:i+1,overs:Math.floor((i+1)/6)+'.'+((i+1)%6),batter:i<4?'Reed':'Jones',bowler:'Smith',batRuns:[0,6,7,12].includes(i)?6:0,wicket:i===3,wickets:i>=3?1:0,runs:6*[0,6,7,12].filter(n=>n<=i).length}));
const h=rows.map(x=>({...x,added:x.batRuns}));
for(const [qs,re] of [
[['How many deliveries remain in the current over?', 'Balls left in the over?', 'Deliveries remaining this over?', 'How many balls are left in this over?'],/\b5 balls\b/],
[['How many wickets fell this over?', 'Wickets lost in the current over?', 'Wickets down this over?'],/\b0 wickets\b/],
[['How many runs were scored across the past 2 full overs?', 'Runs from the previous two overs?'],/\b18 runs\b/],
[['How many sixes were hit during the last two overs?', 'Sixes across the past 2 overs?'],/\b3 sixes\b/]])for(const q of qs)test(q,async()=>{assert.match(await answer(q,h),re);assert.equal(calls,0)});
