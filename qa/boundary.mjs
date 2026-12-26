import test from 'node:test';import assert from 'node:assert/strict';
process.env.AI_KEY='';process.env.AI2_ENABLE='0';globalThis.fetch=()=>{throw Error('Network blocked')};
const {answer}=await import('./ai.js');
function fixture(events,innings=1,offset=0){let legal=0,runs=0,wickets=0;return events.map((v,i)=>{const over=1+Math.floor(legal/6),legalBall=typeof v==='number'||v==='W',batRuns=v==='Nb6'?6:typeof v==='number'?v:0,added=batRuns+Number(!legalBall);legal+=Number(legalBall);runs+=added;wickets+=Number(v==='W');return {game:1,innings,battingTeam:innings===1?'AUS':'IND',seq:offset+i+1,over,overEnd:legalBall&&legal%6===0,legalBall,legal,overs:`${Math.floor(legal/6)}.${legal%6}`,batter:'Reed',bowler:'Smith',batRuns,added,runs,wicket:v==='W',wickets,result:v}})}
const q='Balls left this over?', no=/can’t verify/;
const six=fixture([0,0,0,0,0,0]);
for(const [name,data,re] of [
 ['sixth ball missing end flag',six.map(x=>({...x,overEnd:false})),no],
 ['premature end inside over',fixture([1,2]).map((x,i)=>({...x,overEnd:i===0})),no],
 ['over zero',fixture([1]).map(x=>({...x,over:0})),no],
 ['over 21',fixture([1]).map(x=>({...x,over:21,legal:121})),no],
 ['opening wide after six',fixture([0,0,0,0,0,0,'Wd']),/6 balls left/],
 ['second innings reset',[...six,...fixture([1],2,6)],/5 balls left/],
 ['twentieth over fifth delivery',fixture(Array(119).fill(0)),/1 ball left/]
]) test(name,async()=>assert.match(await answer(q,data),re));
