import assert from 'node:assert/strict'
import {setTimeout as delay} from 'node:timers/promises'
const url=new URL(process.argv[2]||'https://live.krikbuzzsports.workers.dev').origin
const number=Math.max(1,Math.min(50,Number(process.argv[3])||50))
const sockets=[]
async function get(path){
 for(let i=0;i<40;i++){
  const r=await fetch(url+path,{redirect:'error',signal:AbortSignal.timeout(12000)})
  if(r.status===503){await delay(400);continue}
  assert(r.ok,'HTTP '+r.status+' '+path);return r.json()
 }
 throw Error('Hosted catch-up timeout')
}
async function wait(fn,ms=25000){const end=Date.now()+ms;while(!fn()){if(Date.now()>end)throw Error('Timed out');await delay(25)}}
function connect(id,cursor){
 const ws=new WebSocket(url.replace(/^http/,'ws')+'/ws?matchId='+id+'&since='+cursor)
 sockets.push(ws);let ready=false;const log=[]
 ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.type==='ready')ready=true;if(m.type==='ball')log.push({m,at:Date.now()})})
 return {ws,log,ready:()=>ready}
}
try{
 const health=await get('/api/health');assert.equal(health.status,'ok')
 const shell=await fetch(url).then(r=>r.text());assert.match(shell,/Krikbuzz Live/i)
 const {matches}=await get('/api/matches')
 for(const id of ['demo','cape','oval']){
  const current=matches.find(x=>x.id===id).latest
  const b=(await get('/api/matches/'+id+'/balls?since='+(current.seq-1)+'&limit=1')).balls[0]
  assert.deepEqual(b,current)
  const answer=await fetch(url+'/api/matches/'+id+'/ask',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({question:'current batter'}),signal:AbortSignal.timeout(15000)}).then(r=>r.json())
  assert.match(answer.answer,/on strike|innings has ended|innings has ended/i)
  console.log('PASS public match '+id)
 }
 const cursor=(await get('/api/matches')).matches.find(m=>m.id==='demo').latest.seq
 const clients=Array.from({length:number},()=>connect('demo',cursor))
 await wait(()=>clients.every(c=>c.ready()))
 // Ignore replay already due during connection establishment. Sample three common subsequent events.
 const head=Math.max(...clients.flatMap(c=>c.log.map(x=>x.m.seq)),cursor)
 await wait(()=>clients.every(c=>c.log.filter(x=>x.m.seq>head).length>=3))
 const selected=clients[0].log.filter(x=>x.m.seq>head).slice(0,3)
 for(const client of clients)assert.deepEqual(client.log.filter(x=>x.m.seq>head).slice(0,3).map(x=>x.m),selected.map(x=>x.m))
 const delayMs=clients.flatMap(c=>c.log.filter(x=>x.m.seq>head).slice(0,3).map(x=>x.at-x.m.at)).sort((a,b)=>a-b)
 console.log('PASS',number,'public clients; identical',delayMs.length,'deliveries; apparent delays',JSON.stringify({min:delayMs[0],p95:delayMs[Math.ceil(delayMs.length*.95)-1],max:delayMs.at(-1)}),'ms (clock dependent)')
 if(delayMs.at(-1)>=1000)throw Error('One-second release target missed. Check clocks and network.')
 const last=selected.at(-1).m.seq;clients[0].ws.close()
 await delay(6500)
 const recovered=connect('demo',last);await wait(()=>recovered.ready())
 assert(recovered.log.length>=1)
 assert(recovered.log.every((x,i)=>x.m.seq===last+i+1))
 console.log('PASS reconnect with ordered replay')
}finally{for(const s of sockets)try{s.close()}catch{}}
