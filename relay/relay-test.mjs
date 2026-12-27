import assert from 'node:assert/strict'
import {boot} from '../tests/runtime.mjs'
import {startPublisher} from './publisher.mjs'
import {startGateway} from './gateway.mjs'
import {createClient} from 'redis'
import {setTimeout as delay} from 'node:timers/promises'
const runtime=await boot()
const redis=process.env.REDIS_URL
const links=[],listeners=new Map(),groups=[],sockets=[]
let stop
const wait=async fn=>{const end=Date.now()+30000;while(!fn()){if(Date.now()>end)throw Error('Timed out');await delay(25)}}
const localSubscribe=async(c,fn)=>{if(!listeners.has(c))listeners.set(c,new Set());listeners.get(c).add(fn);return ()=>listeners.get(c).delete(fn)}
async function client(){const c=createClient({url:redis});c.on('error',()=>{});await c.connect();links.push(c);return c}
try{
 const origin=runtime.origin,prefix='kb-test-'+crypto.randomUUID()
 let publish=async(c,m)=>{for(const fn of listeners.get(c)||[])fn(m)}
 if(redis){const p=await client();publish=(c,m)=>p.publish(c,m)}
 for(let i=0;i<2;i++){
  let subscribe=localSubscribe
  if(redis){const c=await client();subscribe=async(ch,fn)=>{await c.subscribe(ch,fn);return ()=>c.unsubscribe(ch)}}
  groups.push(await startGateway({origin,subscribe,prefix}))
 }
 stop=startPublisher({origin,publish,prefix})
 const anchor=(await fetch(origin+'/api/matches').then(r=>r.json())).matches[0].latest.seq
 function connect(i,cursor){
  const ws=new WebSocket(groups[i].origin.replace('http','ws')+'/ws?matchId=demo&since='+cursor)
  sockets.push(ws);const log=[];let ready=false
  ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.type==='ready')ready=true;if(m.type==='ball')log.push(m)})
  return {ws,log,ready:()=>ready}
 }
 const clients=Array.from({length:50},(_,i)=>connect(i%2,anchor))
 await wait(()=>clients.every(c=>c.ready()))
 await wait(()=>clients.every(c=>c.log.length>=3))
 for(const c of clients)assert.deepEqual(c.log.slice(0,3),clients[0].log.slice(0,3))
 console.log('PASS 50 clients across two gateways; identical ordered deliveries; transport '+(redis?'Redis':'in-memory test bus'))
 const cursor=clients[0].log[2].seq
 for(let i=0;i<clients.length;i+=2)clients[i].ws.close()
 await groups[0].close()
 await wait(()=>clients[1].log.at(-1).seq>=cursor+2)
 const replacement=connect(1,cursor)
 await wait(()=>replacement.ready())
 assert.deepEqual(replacement.log.slice(0,2).map(x=>x.seq),[cursor+1,cursor+2])
 console.log('PASS gateway failure, other gateway continues, exact replay on reconnect')
 assert.equal((await fetch(groups[1].origin+'/api/health').then(r=>r.json())).status,'ok')
 console.log('PASS same-origin HTTP forwarding')
}finally{
 stop?.();for(const s of sockets)try{s.close()}catch{}
 for(const g of groups.slice(1))await g.close().catch(()=>{})
 for(const c of links)c.destroy()
 await runtime.dispose()
}
