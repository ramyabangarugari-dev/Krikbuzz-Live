import {askMatch} from './natural.mjs'
import {deliver} from './engine.js'
import assert from 'node:assert/strict'
function build(events,r=0){
 const rows=[]
 for(const e of events)rows.push(deliver(rows.at(-1),e,()=>r))
 return rows
}
let passed=0
async function test(events,qs,pattern,r=0){
 for(const q of qs){
  const a=await askMatch(q,build(events,r))
  assert.match(a,pattern,q+' => '+a)
  passed++
 }
}
const bat=['current batter','current batman','current batsman','current batsmen','current batter name','who is the current batter?','who is batting now','both batsmen','present batsman','striker','non striker','who is on strike','current batting pair','currently batting','batter on the pitch']
const wicket=['current wicket done by','current wicket taken by','latest wicket','current wicket','last wkt','who took the last wicket?','last wicket taken by whom','who got the current wicket','who just got the wicket','which bowler took the last wicket','wicket done by','latest dismissal']
await test([1],bat,/Cooper on strike, Reed/)
await test([0,0,0,0,0,0],bat,/Cooper on strike, Reed/)
await test([1,'W',0],bat,/Finch on strike, Reed/)
await test([1,'W',0],wicket,/Vijay took the wicket of Cooper. Caught by Aarav/)
await test([1,'W',0],wicket,/Cooper was run out by .*No wicket credited/,0.9)
await test([1],wicket,/No wickets/)
await test(Array(10).fill('W'),bat,/innings has ended/)
await test([1,'W',0],['new batter'],/Finch came in after Cooper/)
await test([1,'W'],['current wicket done by'],/Bowled/,0.3)
await test([1,'W'],['current wicket done by'],/LBW/,0.6)
console.log('PASS',passed,'short question checks')
