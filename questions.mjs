import {askMatch} from './natural.mjs'
import {deliver} from './engine.js'
import assert from 'node:assert/strict'
const h=[]
for(const v of [4,'Wd',6,0,2,0,0,1,'W',0,4,0,0,...Array(9).fill('W'),6,0,4,0,2,0,'Wd',1]){
 const b=deliver(h.at(-1),v,()=>0)
 h.push(b)
}
const end=h.at(-1)
console.log(end.overs,end.runs,end.target,end.legal,end.battingTeam)
const cases=[
 ['Hey, could you please tell me what the score is right now?',/14\/0|14 runs/],
 ['Can you tell me the current score?',/14\/0/],
 ["What's the score now?",/14\/0/],
 ['How many runs did Australia score?',/18\/10/],
 ['what was the score in first innings?',/18\/10/],
 ['who is batting right now?',/Aarav.*Dev|Dev.*Aarav/],
 ["who's on strike?",/on strike/],
 ['Who is bowling this over?',/Miller/],
 ['How many balls are left?',/113 balls/],
 ['How many wickets do we have in hand?',/10 wickets/],
 ['How many more runs do we need to win?',/5 runs needed from 113 balls/],
 ['what is the required run rate?',/0.27/],
 ['what is the current run rate?',/12.00/],
 ['what is the target?',/19/],
 ['how many runs came in the last over?',/12 runs/],
 ['how many runs in this over?',/2 runs/],
 ['how many sixes were hit in the last over?',/1 six/],
 ['how many boundaries have been hit so far?',/2 boundaries/],
 ['how many dot balls in the powerplay?',/3 dot balls/],
 ['how many wides so far?',/1 wide/],
 ['who scored the most runs?',/Aarav.*12 runs/],
 ['Which batter has the most runs?',/Aarav.*12 runs/],
 ['Who is the leading run getter?',/Aarav.*12 runs/],
 ['who smashed the most sixes?',/Aarav/],
 ['who hit the most fours?',/Aarav/],
 ["what's Aarav's strike rate?",/200.00/],
 ['How many runs has Aarav scored?',/12 runs/],
 ['What happened on the last ball?',/Dev/],
 ['Who hit the last six?',/Aarav/],
 ['Give me a match summary',/5 to win/],
 ['How fast was the last delivery?',/km\/h/],
 ['Who took the most wickets?',/No bowler/],
 ['What are the bowling figures for Miller?',/0 wickets for 2 runs/],
 ['who got out last?',/No wickets/],
 ['what is the current partnership?',/14 runs/],
 ['how many runs in last 2 overs in the first innings?',/5 runs/],
 ['how many runs did Unknownperson score?',/verify/],
 ['Who will win tomorrow?',/future/],
 ['how many runs in over 19?',/not available/]
]
let misses=0
for(const [q,re] of cases){const a=await askMatch(q,h);if(!re.test(a)){console.log('MISS',q,a);misses++}}
console.log('Ask',cases.length-misses,'/',cases.length)
assert.equal(misses,0)
