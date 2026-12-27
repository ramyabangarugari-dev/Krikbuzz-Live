import assert from 'node:assert/strict'
import {boot} from './runtime.mjs'
import {setTimeout as delay} from 'node:timers/promises'
const runtime=await boot({seedHistory:4200})
const sockets=[]
const wait=async(fn,ms=50000)=>{const end=Date.now()+ms;while(!fn()){if(Date.now()>end)throw Error('Replay timed out');await delay(25)}}
try{
 const r=await fetch(runtime.origin+'/api/matches/demo/balls?since=0')
 assert(r.ok)
 const full=await r.json()
 assert(full.balls.length>=4200)
 assert.equal(full.balls.length,full.head)
 assert(full.balls.every((b,i)=>b.seq===i+1))
 assert.equal(full.more,false)
 const page=await fetch(runtime.origin+'/api/matches/demo/balls?since=0&limit=1024').then(r=>r.json())
 assert.equal(page.balls.length,1024);assert(page.more)
 assert.deepEqual(page.balls,full.balls.slice(0,1024))
 assert.equal((await fetch(runtime.origin+'/api/matches/demo/balls?since=0&limit=1.25')).status,400)
 console.log('PASS complete HTTP history without limit, exact paging and validated limit',full.head)
 function connect(since){
  const ws=new WebSocket(runtime.origin.replace('http','ws')+'/ws?matchId=demo&since='+since)
  sockets.push(ws)
  const log=[];let ready=null,reset=false
  ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.type==='ready')ready={seq:m.seq,count:log.length};if(['catchup','reset'].includes(m.type))reset=true;if(m.type==='ball')log.push(m)}
  return {log,ready:()=>ready,reset:()=>reset}
 }
 const long=connect(0),short=connect(full.head-3)
 await wait(()=>long.ready()&&short.ready())
 for(const [c,since] of [[long,0],[short,full.head-3]]){
  assert(!c.reset());assert.equal(c.ready().count,c.ready().seq-since)
  assert(c.log.every((b,i)=>b.seq===since+i+1))
 }
 assert.deepEqual(long.log.slice(0,full.head),full.balls)
 await wait(()=>long.log.at(-1).seq>long.ready().seq&&short.log.at(-1).seq>short.ready().seq)
 assert(long.log.every((b,i)=>b.seq===i+1))
 console.log('PASS two concurrent reconnects including >4,096 WebSocket deliveries; exact history before ready; next live delivery ordered')
}finally{for(const ws of sockets)try{ws.close()}catch{};await runtime.dispose()}
