import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { advance,award,buckets,createArena,distribution } from '../arena.js'
import { deliver } from '../engine.js'

test('All 9 combinations including both range borders',()=>{
  for(const n of [0,5,6,10,11,30])
    assert.deepEqual(buckets.map(k=>award(k,n)),n<6?[10,3,0]:n<11?[3,10,3]:[0,3,10])
})
test('Crowd rounding, empty round and submitted voters only',()=>{
  assert.deepEqual(distribution([0,0,0]),{total:0,percentages:[0,0,0]})
  assert.deepEqual(distribution([4,13,3]),{total:20,percentages:[20,65,15]})
  assert.deepEqual(distribution([1,1,1]).percentages,[34,33,33])
})
function fixture(){
  const db=new DatabaseSync(':memory:')
  db.exec(`CREATE TABLE picks(uid,game,innings,over,bucket,points,PRIMARY KEY(uid,game,innings,over));
    CREATE TABLE settled(game,innings,over,at,PRIMARY KEY(game,innings,over));`)
  const arena=createArena(db)
  function enter(uid,over,bucket){
    db.prepare('INSERT INTO picks VALUES(?,1,1,?,?,NULL)').run(uid,over,bucket)
    arena.record(uid,{game:1,innings:1,over})
  }
  let b
  function play(result){
    const first=!b||b.overEnd||b.inningsEnd
    b=deliver(b,result,()=>0)
    b.at+=10
    arena.delivery(b,first)
    return b
  }
  const view=uid=>arena.view(b,uid,[],5)
  return {db,arena,enter,play,view}
}
test('Freeze on a wide, display after reload, settle once, skip abandoned picks',()=>{
  const {db,arena,enter,play,view}=fixture()
  enter(1,1,'0-5');enter(2,1,'6-10');enter(3,1,'11+')
  const first=play('Wd')
  assert.equal(first.legal,0)
  assert.equal(view(1).current.bucket,'0-5')
  assert.deepEqual(view(1).current.percentages,[34,33,33])
  enter(1,2,'11+')
  const reloaded=createArena(db)
  assert.equal(reloaded.view(first,1,[],5).current.total,3)
  assert.equal(reloaded.view(first,1,[],5).next.total,1)
  for(let i=0;i<5;i++)play(0)
  assert.equal(view(1).total,0)
  const end=play(2)
  arena.delivery(end,false)
  assert.equal(view(1).history[0].actual,3)
  assert.deepEqual([1,2,3].map(uid=>view(uid).total),[10,3,0])
  assert.ok(view(1).unlocked.some(a=>a.badge==='top'))
  assert.equal(view(3).unlocked.length,0)
  assert.equal(view(99).unlocked.length,0)
  for(let i=0;i<6;i++)play('W')
  enter(2,3,'0-5')
  play('W')
  enter(2,4,'6-10')
  for(let i=0;i<3;i++)play('W')
  assert.deepEqual(view(2).history.slice(0,2).map(x=>x.points),[-1,-1])
  assert.equal(view(2).total,3)
  db.close()
})
test('All non-ranking badge thresholds, including missed overs',()=>{
  const earned=new Set()
  let previous={}
  for(let i=1;i<=502;i++){
    const {s,earned:ids}=advance(previous,{game:Math.ceil(i/20),ordinal:i,points:i<=2?0:10,timed:true})
    previous=s
    ids.forEach(id=>earned.add(id))
    if(i===9)assert.ok(!earned.has('quick'))
    if(i===501)assert.ok(!earned.has('hall'))
  }
  assert.deepEqual([...earned].sort(),['master','elite','legend','hall','perfect','consistent','hot','century','comeback','quick','specialist'].sort())
  assert.equal(advance(previous,{game:30,ordinal:510,points:3,timed:false}).s.streak,1)
})
test('Older submissions are recovered from stored balls, history pagination preserves latest result',()=>{
  const {db,arena}=fixture()
  db.exec('CREATE TABLE balls(seq PRIMARY KEY,game,body)')
  let b
  for(let i=0;i<36;i++){
    b=deliver(b,1)
    db.prepare('INSERT INTO balls VALUES(?,?,?)').run(b.seq,b.game,JSON.stringify(b))
    if(b.overEnd)db.prepare("INSERT INTO picks VALUES(1,1,1,?,'6-10',10)").run(b.over)
  }
  arena.migrate()
  arena.migrate()
  const old=arena.view(b,1,[],5,5)
  assert.equal(old.total,60)
  assert.equal(old.history[0].over,1)
  assert.equal(old.latestResult.over,6)
  assert.equal(old.more,false)
  assert.equal(old.unlocked.some(x=>x.badge==='quick'),false)
  db.close()
})
