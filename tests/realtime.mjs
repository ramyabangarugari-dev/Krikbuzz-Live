import assert from 'node:assert/strict'
import {boot} from './runtime.mjs'
import {setTimeout as delay} from 'node:timers/promises'
const runtime=await boot()
const sockets=[]
const wait=async fn=>{const end=Date.now()+25000;while(!fn()){if(Date.now()>end)throw Error('Timed out');await delay(20)}}
function connect(base,cursor,room='demo'){
 const ws=new WebSocket(base.replace(/^http/,'ws')+'/ws?matchId='+room+'&since='+cursor)
 sockets.push(ws)
 const log=[];let ready=false
 ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.type==='ready')ready=true;if(m.type==='ball')log.push({m,at:Date.now()})})
 return {ws,log,ready:()=>ready}
}
try{
 const origin=runtime.origin
 const get=async path=>(await fetch(origin+'/api/'+path)).json()
 const anchor=(await get('matches')).matches.find(m=>m.id==='demo').latest.seq
 const clients=Array.from({length:50},()=>connect(origin,anchor))
 await wait(()=>clients.every(c=>c.ready()))
 await wait(()=>clients.every(c=>c.log.length>=3))
 const reference=clients[0].log.slice(0,3).map(x=>x.m)
 for(const c of clients)assert.deepEqual(c.log.slice(0,3).map(x=>x.m),reference)
 const data=await get('matches/demo/balls?since='+anchor)
 assert.deepEqual(data.balls.slice(0,3),reference)
 const delays=clients.flatMap(c=>c.log.slice(0,3).map(x=>x.at-x.m.at))
 assert(Math.max(...delays)<1000)
 console.log('PASS 50 simultaneous direct clients; 150 identical deliveries; local max',Math.max(...delays),'ms')
 const last=reference.at(-1).seq;clients[0].ws.close()
 await wait(()=>clients[1].log.at(-1).m.seq>=last+2)
 const resumed=connect(origin,last)
 await wait(()=>resumed.ready())
 assert.deepEqual(resumed.log.slice(0,2).map(x=>x.m.seq),[last+1,last+2])
 await wait(()=>resumed.log.some(x=>x.m.seq>=last+3))
 console.log('PASS ordered replay before subsequent live delivery')
 const html=await fetch(origin).then(x=>x.text())
 assert.match(html,/Krikbuzz Live/)
 for(const f of ['app.js','rules.js','arena-ui.js','sw.js','style.css','icon.svg'])assert((await fetch(origin+'/'+f)).ok)
 console.log('PASS app shell and core assets on Worker runtime')
}finally{for(const ws of sockets)try{ws.close()}catch{};await runtime.dispose()}
