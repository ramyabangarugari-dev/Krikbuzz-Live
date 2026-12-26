import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { deliver } from '../engine.js'

test('Two fans, concurrent duplicate, WebSocket split, locked restart, settlement and replay',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'kb-round-'))
  const env={...process.env,PORT:'0',DB_PATH:join(dir,'test.db'),AI_KEY:'',REDIS_URL:'',SINGLE_MATCH:'1'}
  let server,origin,ws
  async function start(){
    server=spawn(process.execPath,['server.js'],{env})
    const [line]=await once(server.stdout,'data')
    origin='http://127.0.0.1:'+line.toString().trim().split(' ').at(-1)
  }
  async function stop(){
    ws?.close()
    if(server?.exitCode===null){
      const end=once(server,'exit')
      server.kill()
      await end
    }
  }
  t.after(async()=>{await stop();await rm(dir,{force:true,recursive:true})})
  async function call(path,token,body,status=200){
    const url=origin+'/api/'+(path.startsWith('auth')?'':'matches/demo/')+path
    const r=await fetch(url,{method:body?'POST':'GET',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(body)})
    assert.equal(r.status,status,path)
    return r.json()
  }
  await start()
  const a=await call('auth/signup','',{email:'one@example.org',password:'password-one',name:'First'})
  const b=await call('auth/signup','',{email:'two@example.org',password:'password-two',name:'Second'})
  await stop()
  // Use a fresh, long first innings so a random chase cannot finish during this test.
  const db=new DatabaseSync(env.DB_PATH)
  db.exec("DELETE FROM balls; DELETE FROM settled; DELETE FROM rounds; DELETE FROM results; UPDATE users SET role='admin' WHERE id=1")
  const ball=deliver(null,0)
  db.prepare('INSERT INTO balls VALUES(?,?,?)').run(1,1,JSON.stringify(ball))
  db.close()
  await start()
  const initial=await call('arena',a.token)
  const pick={game:1,innings:1,over:2,bucket:'0-5'}
  await call('predictions','',pick,401)
  ws=new WebSocket(origin.replace('http','ws')+'/ws?matchId=demo&since='+initial.seq)
  const received=new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>reject(Error('Crowd update missed')),8000)
    ws.onmessage=e=>{
      const m=JSON.parse(e.data)
      if(m.type==='crowd' && m.total===2){clearTimeout(timeout);resolve(m)}
    }
  })
  await once(ws,'open')
  const duplicate=()=>fetch(origin+'/api/matches/demo/predictions',{method:'POST',headers:{authorization:'Bearer '+a.token},body:JSON.stringify(pick)})
  const [r1,r2]=await Promise.all([duplicate(),duplicate(),call('predictions',b.token,{...pick,bucket:'11+'})])
  assert.deepEqual([r1.status,r2.status].sort(),[200,409])
  assert.deepEqual((await received).percentages,[50,0,50])
  const tick=async()=> (await call('simulate',a.token,{})).ball
  let latest=await tick()
  while(latest.over<2)latest=await tick()
  await call('predictions',b.token,{...pick,bucket:'6-10'},409)
  await stop()
  await start()
  const state=await call('arena',a.token)
  assert.equal(state.current.bucket,'0-5')
  assert.deepEqual(state.current.percentages,[50,0,50])
  assert.equal(state.rank,null)
  while(!latest.overEnd && !latest.inningsEnd)latest=await tick()
  const final=await call('arena',b.token)
  assert.equal(final.history[0].actual,latest.overEnd?latest.overRuns:null)
  assert.equal(final.history[0].bucket,'11+')
  assert.deepEqual(final.history[0].crowd.percentages,[50,0,50])
  assert.equal(final.top.length,latest.overEnd?2:0)
  await stop()
  await start()
  const after=await call('arena',b.token)
  assert.equal(after.total,final.total)
  assert.deepEqual(after.unlocked,final.unlocked)
})
