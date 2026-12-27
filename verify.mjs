import {Coordinator} from './worker.mjs'
import {deliver} from './engine.js'
import {DatabaseSync} from 'node:sqlite'
import assert from 'node:assert/strict'
for(const result of ['Wd','Nb']){
 const b=deliver(null,result)
 assert.deepEqual([b.runs,b.overs],[1,'0.0'])
}
let b
for(let i=0;i<66;i++)b=deliver(b,0)
assert.deepEqual([b.label,b.overs],['10.6','11.0'])
console.log('PASS first-ball extras and over rollover')
const db=new DatabaseSync(':memory:')
let now=100000,alarm=null
const clock=Date.now
Date.now=()=>now
let watching=false
const ctx={getWebSockets:()=>watching?[{send(){}}]:[],storage:{getAlarm:()=>alarm,setAlarm:v=>alarm=v,sql:{exec:(q,...params)=>({toArray:()=>db.prepare(q).all(...params)})},transactionSync(fn){db.exec('BEGIN');try{const out=fn();db.exec('COMMIT');return out}catch(e){db.exec('ROLLBACK');throw e}}}}
let w=new Coordinator(ctx,{UNTIL:1e12})
const get=async path=>(await w.fetch(new Request('https://lab/api/'+path))).json()
try{
 await get('matches')
 assert.equal(alarm,null)
 watching=true
 await get('matches')
 assert.ok(alarm)
 console.log('PASS no idle alarm and viewer wake')
 for(let i=2;i<=720;i++){
  now=alarm;alarm=null;await w.alarm()
  if(i===305){
   watching=false
   now=alarm;alarm=null;await w.alarm()
   assert.equal(alarm,null)
   now+=2900*99
   w=new Coordinator(ctx,{UNTIL:1e12})
   for(let part=0;part<6;part++)assert.equal((await get('matches')).catchingUp,true)
   watching=true
   const {matches}=await get('matches')
   assert.ok(matches.every(m=>m.latest.seq===405))
   assert.ok(alarm)
   i=405
   console.log('PASS idle recovery 305 to 405 across coordinator restart')
  }
  if(i===302)w=new Coordinator(ctx,{UNTIL:1e12})
 }
 assert.ok(alarm)
 const {results}=await get('records')
 for(const id of ['demo','cape','oval']){
  const path='matches/'+id+'/'
  const {games}=await get(path+'history')
  const {balls}=await get(path+'balls?since=0')
  assert.equal(balls.length,720)
  assert(games.length>0)
  assert.deepEqual(games,results.filter(b=>b.matchId===id))
  for(const game of games){
   const replay=await get(path+'history?game='+game.game)
   assert.deepEqual(replay.balls,balls.filter(b=>b.game===game.game))
   assert.deepEqual(replay.balls.at(-1),game)
  }
  const current=(await get(path+'balls')).balls
  assert.deepEqual(current,balls.filter(b=>b.game===balls.at(-1).game))
  console.log('PASS',id,720,'events, completed records and exact replay, current game',current[0].game)
 }
 for(let n=721;n<=1470;n++){now=alarm;alarm=null;await w.alarm()}
 const window=await get('matches/demo/balls?since=1&limit=1024')
 assert(!window.reset&&window.first===1&&window.balls.length===1024&&window.more)
 const tail=await get('matches/demo/balls?since='+window.balls.at(-1).seq)
 assert.equal(tail.balls.at(-1).seq,1470)
 assert(!tail.more)
 const complete=await get('matches/demo/balls?since=1')
 assert.equal(complete.balls.length,1469);assert.equal(complete.balls.at(-1).seq,1470);assert(!complete.more)
 for(const id of ['demo','cape','oval']){
  const path='matches/'+id+'/history'
  const {games}=await get(path)
  assert(games.length)
  for(const game of games){
   const {balls}=await get(path+'?game='+game.game)
   assert.equal(balls[0].innings,1)
   assert.deepEqual(balls.at(-1),game)
  }
 }
 console.log('PASS full retained history beyond 1440, paginated replay and exact completed games')
 now+=86400000
 w=new Coordinator(ctx,{})
 const target=1470+Math.floor(86400000/2900)
 for(let i=0;i<2000;i++){
  if(!w.sync())break
 }
 const after=await get('matches')
 assert.equal(after.matches[0].latest.seq,target)
 const saved=await get('matches/demo/balls?since=1470&limit=16')
 assert(!saved.reset&&saved.balls.length===16&&saved.balls[0].seq===1471)
 assert.equal(db.prepare('SELECT count(*) n FROM ticks').get().n,target)
 console.log('PASS 24-hour idle catch-up without deleting any deliveries',target)
}finally{Date.now=clock;db.close()}
