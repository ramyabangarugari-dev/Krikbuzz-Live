import assert from 'node:assert/strict'
import {deliver} from '../engine.js'
import test from 'node:test'
Object.assign(process.env,{AI_KEY:'mock',AI_MODEL:'mock',AI_URL:'https://mock.invalid'})
const {answer}=await import('../ai.js')
let calls=0,reply
globalThis.fetch=async()=>{calls++;return Response.json({choices:[{message:{content:reply}}]})}
const rows=[]
for(const x of [4,0,1]) rows.push(deliver(rows.at(-1),x))
test('Which player has accumulated the most runs? top',async()=>{calls=0;reply='top';assert.match(await answer('Which player has accumulated the most runs?',rows),/5 runs/);assert.equal(calls,1)})
test('Who is the leading run getter? top',async()=>{calls=0;reply='top';assert.match(await answer('Who is the leading run getter?',rows),/5 runs/);assert.equal(calls,1)})
test('Who is first on the batting chart? current',async()=>{calls=0;reply='current';assert.match(await answer('Who is first on the batting chart?',rows),/verify/);assert.equal(calls,1)})
test('How many runs did Kohli score? score',async()=>{calls=0;reply='score';assert.match(await answer('How many runs did Kohli score?',rows),/verify/);assert.equal(calls,0)})
test('How many deliveries remain? balls',async()=>{calls=0;reply='balls';assert.match(await answer('How many deliveries remain?',rows),/117 balls/);assert.equal(calls,1)})
test('Who is the top scorer? top',async()=>{calls=0;reply='top';assert.match(await answer('Who is the top scorer?',rows),/5 runs/);assert.equal(calls,0)})
test('Who is the leading run getter? 999 runs',async()=>{calls=0;reply='999 runs';assert.match(await answer('Who is the leading run getter?',rows),/verify/);assert.equal(calls,1)})
test('Fours and sixes? four',async()=>{calls=0;reply='four';assert.match(await answer('Fours and sixes?',rows),/one statistic/);assert.equal(calls,0)})
test('Who is the leading run getter? ',async()=>{calls=0;reply='';assert.match(await answer('Who is the leading run getter?',rows),/verify/);assert.equal(calls,1)})
