import test from 'node:test';import assert from 'node:assert/strict';
process.env.AI_KEY='';process.env.AI2_ENABLE='0';globalThis.fetch=()=>{throw Error('Network blocked')};
const {answer}=await import('./ai.js');
const rows=Array.from({length:13},(_,i)=>({game:1,innings:1,battingTeam:'AUS',seq:i+1,over:1+Math.floor(i/6),overEnd:i%6===5,legalBall:true,legal:i+1,overs:Math.floor((i+1)/6)+'.'+((i+1)%6),batter:'Reed',bowler:'Smith',batRuns:[0,6,7,12].includes(i)?6:0,wicket:i===3,wickets:i>=3?1:0,runs:6*[0,6,7,12].filter(n=>n<=i).length}));
for(const q of ['Sixes this over or last over?', 'Runs in the last over and this over?', 'Sixes in the last 2 overs or previous 3 overs?', 'Runs in over 1 or over 2?', 'Runs in the first innings or second innings?', 'Runs in innings 1 and innings 2?']) test(q,async()=>assert.match(await answer(q,rows),/please specify one/i));
test('clear single scope',async()=>assert.match(await answer('Sixes this over?',rows),/1 six\./));
