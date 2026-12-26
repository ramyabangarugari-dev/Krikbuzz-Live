import test from 'node:test'
import assert from 'node:assert/strict'
import {deliver} from '../engine.js'
import {answer} from '../ai.js'
import {shortCall,callText} from '../public/match.js'
import {historyChunks} from '../history.js'
import {DatabaseSync} from 'node:sqlite'

test('Three and five runs are recorded and narrated as their actual values',()=>{
  for(const runs of [3,5]){
    const b=deliver(null,runs)
    assert.equal(b.runs,runs)
    assert.match(b.commentary,new RegExp(runs+' runs|Three runs|Five runs','i'))
    assert.match(shortCall(b),new RegExp(runs+' runs'))
    assert.doesNotMatch(callText(b),/single|six/i)
  }
  assert.throws(()=>deliver(null,7),/Invalid/)
})
test('Final-ball wicket never introduces an unused batter',()=>{
  let b
  for(let i=0;i<119;i++)b=deliver(b,0)
  const old=[b.striker,b.partner].sort()
  b=deliver(b,'W')
  assert.ok(b.inningsEnd)
  assert.deepEqual([b.striker,b.partner].sort(),old)
})
test('Factual team rates and completed result use recorded innings instead of hardcoded teams',async()=>{
  let b;const rows=[]
  for(let i=0;i<240;i++){
    b=deliver(b,i===0||i===120?2:0)
    rows.push({...b,battingTeam:b.innings===1?'NZ':'IND'})
  }
  assert.match(await answer('New Zealand runs?',rows.slice(0,12)),/2 runs? for 0 wickets/)
  assert.match(await answer('What is the current run rate?',rows.slice(0,12)),/1\.00/)
  assert.match(await answer('Who won the match?',rows),/tied/i)
  assert.match(await answer('Who will win the match?',rows.slice(0,5)),/can’t verify/)
  assert.match(await answer('Who is currently bowling?',rows.slice(0,6)),/last bowler/i)
})
test('Replay cannot silently skip a missing delivery',async()=>{
  const db=new DatabaseSync(':memory:')
  try{
    db.exec('CREATE TABLE balls(seq INTEGER PRIMARY KEY,body TEXT)')
    db.prepare('INSERT INTO balls VALUES(?,?)').run(1,'{"seq":1}')
    db.prepare('INSERT INTO balls VALUES(?,?)').run(3,'{"seq":3}')
    await assert.rejects(async()=>{for await(const _ of historyChunks(db,0,3)){}},/sequence gap/)
  }finally{db.close()}
})

import {readFileSync} from 'node:fs'
import vm from 'node:vm'
const ui=readFileSync(new URL('../public/app.js',import.meta.url),'utf8')
test('Corrupt or unavailable browser storage falls back safely',()=>{
  const code=ui.slice(ui.indexOf('const get ='),ui.indexOf('const save ='))+'\nthis.get=get;'
  for(const getItem of [()=>'{broken',()=>{throw Error('denied')},()=>JSON.stringify({})]){
    const ctx={localStorage:{getItem},storageKey:k=>k}
    vm.runInNewContext(code,ctx)
    assert.equal(JSON.stringify(ctx.get('balls',[])),'[]')
  }
})
test('Offline service worker uses coherent cached shell and opens matching notification',async()=>{
  const handlers={},opened=[];
  const cached=new Response('cached shell')
  const context={
    self:{addEventListener:(k,fn)=>handlers[k]=fn},location:{origin:'https://example.test'},
    caches:{open:async()=>({match:async()=>cached})},URL,Response,
    clients:{matchAll:async()=>[],openWindow:async url=>opened.push(url)},
    fetch:async()=>new Response('unavailable',{status:503})
  }
  vm.runInNewContext(readFileSync(new URL('../public/sw.js',import.meta.url),'utf8'),context)
  let response;
  handlers.fetch({request:{url:'https://example.test/',method:'GET',mode:'navigate'},respondWith:p=>response=p})
  assert.equal(await (await response).text(),'cached shell')
  let click;
  handlers.notificationclick({notification:{close(){},data:{match:'cape',game:1}},waitUntil:p=>click=p})
  await click;
  assert.deepEqual(opened,['/?match=cape'])
})

import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {deflateRawSync} from 'node:zlib'
test('Compressed legacy history rebuilds all results and paginates beyond 100 games',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'krik-final-')),file=join(dir,'demo.db')
  let proc
  try{
    const db=new DatabaseSync(file)
    db.exec('CREATE TABLE balls(seq INTEGER PRIMARY KEY,game INTEGER,body TEXT); BEGIN')
    const insert=db.prepare('INSERT INTO balls VALUES(?,?,?)')
    let b
    for(let i=0;i<2100;i++){
      b=deliver(b,'W',()=>0.2)
      b.matchId='demo';b.battingTeam=b.innings===1?'AUS':'IND'
      if(b.innings===2)b.firstScore=[0,10]
      insert.run(b.seq,b.game,deflateRawSync(JSON.stringify(b)))
    }
    db.exec('COMMIT');db.close()
    assert.equal(b.game,105);assert.ok(b.finished)
    proc=spawn(process.execPath,['server.js'],{env:{...process.env,HOST:'127.0.0.1',PORT:'0',DB_PATH:file,SINGLE_MATCH:'1',AI_KEY:'',REDIS_URL:'',BACKUP_DIR:''}})
    const [line]=await once(proc.stdout,'data',{signal:AbortSignal.timeout(10000)})
    const base='http://127.0.0.1:'+line.toString().trim().split(' ').at(-1)+'/api/'
    const page=await (await fetch(base+'records')).json()
    assert.equal(page.results.length,100)
    const older=await (await fetch(base+'records?before='+encodeURIComponent(JSON.stringify(page.next)))).json()
    assert.equal(older.results.length,5)
    assert.equal(older.next,null)
    assert.equal(new Set([...page.results,...older.results].map(x=>x.game)).size,105)
  }finally{
    if(proc&&proc.exitCode===null){const exit=once(proc,'exit');proc.kill();await exit}
    await rm(dir,{force:true,recursive:true})
  }
})
