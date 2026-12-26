import test from 'node:test'
import assert from 'node:assert/strict'
import {deliver} from '../engine.js'
import {answer} from '../ai.js'
test('Fan questions use the requested segment and legal deliveries',async()=>{
 const rows=[]
 for(const result of [1,0,0,0,0,0,0,0,0,0,0,0,6,6,0,0,0,0,'W','Wd',2])
   rows.push(deliver(rows.at(-1)||null,result))
 const check=async (q,re)=>assert.match(await answer(q,rows),re)
 await check('How many sixes were scored in over 3?',/2 sixes/)
 await check('How many runs were scored in the last completed over?',/12 runs/)
 await check('Who is currently bowling?',new RegExp(rows.at(-1).bowler))
 await check('What is the current partnership?',/3 runs from 1 ball/)
 await check('Who will win the match?',/verify/)
 await check('How many runs did an unknown player score?',/verify/)
})
test('Wide, wicket replacement, sixth delivery and new over',()=>{
 const a=deliver(null,'Wd')
 assert.deepEqual([a.runs,a.legal],[1,0])
 let b=deliver(a,'W')
 assert.notEqual(b.batter,deliver(b,0).batter)
 while(b.legal<30)b=deliver(b,0)
 assert.equal(b.label,'4.6')
 assert.equal(deliver(b,0).label,'5.1')
})
test('Remaining screenshot questions use the same innings',async()=>{
 const rows=[]
 for(let i=0;i<31;i++)rows.push(deliver(rows.at(-1)||null,i===0?'W':1,()=>0.3))
 for(const [q,pattern] of [
   ['Who is the highest scorer?',/highest/],
   ['How many wickets are remaining?',/9 wickets remaining/],
   ['What was the score after over 5?',/29 runs for 1 wicket/],
   ['Who took the most wickets?',/1 wicket/]
 ])assert.match(await answer(q,rows),pattern)
})
import { rankingScope } from '../rankings.js'
test('Rankings use Monday and calendar month in IST, with ten games per season',()=>{
 const now=Date.parse('2026-12-23T13:00:00+05:30')
 assert.deepEqual(rankingScope('season',11)[1],[11,20])
 assert.equal(rankingScope('week',11,now)[1][0],Date.parse('2026-12-21T00:00:00+05:30'))
 assert.equal(rankingScope('month',11,now)[1][0],Date.parse('2026-12-01T00:00:00+05:30'))
})
