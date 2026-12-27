import {createServer} from 'node:http'
import {Readable} from 'node:stream'
import {WebSocketServer} from 'ws'
import {createClient} from 'redis'
import {rooms,channel,page} from './common.mjs'
import {fileURLToPath} from 'node:url'
const HOP=new Set(['host','connection','upgrade','transfer-encoding','content-length','content-encoding','keep-alive','proxy-authorization','proxy-authenticate','te','trailer'])
export async function startGateway({origin,subscribe,port=0,host='127.0.0.1',publicOrigin,prefix='krikbuzz-live',isReady=()=>true}){
 origin=new URL(origin).origin
 const wss=new WebSocketServer({noServer:true,maxPayload:1024})
 const peers=new Map(rooms.map(r=>[r,new Set()]))
 const send=(ws,m)=>{
  if(ws.readyState!==1)return false
  if(ws.bufferedAmount>2*1024*1024){ws.terminate();return false}
  ws.send(JSON.stringify(m));return true
 }
 async function replay(ws){
  if(ws.replaying||ws.readyState!==1)return
  ws.replaying=true;ws.buffer=[]
  try{
   for(;;){
    const data=await page(origin,ws.room,ws.cursor)
    if(ws.readyState!==1)return
    if(data.reset){send(ws,{type:'reset',seq:data.head,first:data.first});ws.close(1000);return}
    for(const m of data.balls){if(m.seq!==ws.cursor+1)throw Error('Replay gap');if(!send(ws,m))return;ws.cursor=m.seq}
    if(data.more)continue
    // Process queued live events before declaring ready. No await in this handoff.
    const queued=ws.buffer;ws.buffer=[]
    let gap=false
    for(const m of queued){
     if(m.type==='ball'){
      if(m.seq<=ws.cursor)continue
      if(m.seq!==ws.cursor+1){gap=true;break}
      ws.cursor=m.seq
     }
     if(m.type==='reset'){send(ws,m);ws.close(1000);return}
     if(!send(ws,m))return
    }
    if(gap)continue
    send(ws,{type:'ready',seq:ws.cursor})
    ws.replaying=false;break
   }
  }catch{ws.terminate()}
 }
 const unsub=[]
 for(const room of rooms)unsub.push(await subscribe(channel(room,prefix),raw=>{
  let msg;try{msg=JSON.parse(raw)}catch{return}
  for(const ws of peers.get(room)){
   if(ws.replaying){ws.buffer.push(msg);if(ws.buffer.length>4096)ws.terminate();continue}
   if(msg.type==='ball'){
    if(msg.seq<=ws.cursor)continue
    if(msg.seq!==ws.cursor+1){replay(ws);continue}
    ws.cursor=msg.seq
   }
   send(ws,msg)
   if(msg.type==='reset')ws.close(1000)
  }
 }))
 const accepts=req=>{
  if(!req.headers.origin)return true
  const expected=publicOrigin||'http://'+req.headers.host
  return req.headers.origin===expected
 }
 const server=createServer(async(req,res)=>{
  if(req.url==='/relay-health'){res.writeHead(isReady()?200:503,{'content-type':'application/json'});return res.end(JSON.stringify({status:isReady()?'ok':'unavailable',connections:wss.clients.size}))}
  if(!accepts(req)){res.writeHead(403);return res.end('Origin not allowed')}
  try{
   const url=new URL(req.url,origin)
   if(url.origin!==origin)throw Error('Invalid request URL')
   const headers=new Headers()
   for(const [k,v] of Object.entries(req.headers))if(!HOP.has(k)&&v!==undefined)headers.set(k,Array.isArray(v)?v.join(', '):v)
   if(headers.has('origin'))headers.set('origin',origin)
   const response=await fetch(url,{method:req.method,headers,redirect:'manual',signal:AbortSignal.timeout(15000),...(!['GET','HEAD'].includes(req.method)?{body:Readable.toWeb(req),duplex:'half'}:{})})
   const output={}
   for(const [k,v] of response.headers)if(!HOP.has(k)&&k!=='set-cookie')output[k]=v
   if(response.headers.getSetCookie().length)output['set-cookie']=response.headers.getSetCookie()
   res.writeHead(response.status,output)
   if(response.body)Readable.fromWeb(response.body).pipe(res)
   else res.end()
  }catch{if(!res.headersSent)res.writeHead(502);res.end('Origin unavailable')}
 })
 server.on('upgrade',(req,socket,buffer)=>{
  const u=new URL(req.url,'http://gateway'),room=u.searchParams.get('matchId'),cursor=Number(u.searchParams.get('since')||0)
  if(!isReady()||!accepts(req)||u.pathname!=='/ws'||!rooms.includes(room)||!Number.isSafeInteger(cursor)||cursor<0)return socket.destroy()
  wss.handleUpgrade(req,socket,buffer,ws=>{
   ws.room=room;ws.cursor=cursor;ws.alive=true;ws.replaying=false
   peers.get(room).add(ws)
   ws.on('pong',()=>ws.alive=true);ws.on('message',()=>ws.close(1008,'Read only'))
   ws.on('close',()=>peers.get(room).delete(ws));ws.on('error',()=>ws.terminate())
   replay(ws)
  })
 })
 const interval=setInterval(()=>{for(const ws of wss.clients){if(!ws.alive){ws.terminate();continue}ws.alive=false;ws.ping()}},15000)
 interval.unref()
 await new Promise((ok,fail)=>server.listen(port,host,ok).once('error',fail))
 return {origin:'http://'+(host==='0.0.0.0'?'127.0.0.1':host)+':'+server.address().port,disconnect(){for(const s of wss.clients)s.terminate()},async close(){clearInterval(interval);for(const s of wss.clients)s.terminate();await Promise.all(unsub.map(fn=>typeof fn==='function'?fn():undefined));await new Promise(ok=>server.close(ok))}}
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const origin=process.env.MATCH_ORIGIN
 if(!origin||!process.env.REDIS_URL)throw Error('Set MATCH_ORIGIN and REDIS_URL')
 const client=createClient({url:process.env.REDIS_URL})
 let gateway
 client.on('error',()=>{console.error('Redis subscription unavailable');gateway?.disconnect()})
 await client.connect()
 gateway=await startGateway({origin,port:Number(process.env.PORT||3001),host:'0.0.0.0',publicOrigin:process.env.PUBLIC_ORIGIN,prefix:process.env.KRIK_CHANNEL,isReady:()=>client.isReady,subscribe:async(c,fn)=>{await client.subscribe(c,fn);return ()=>client.unsubscribe(c)}})
 console.log('Krikbuzz Live Redis gateway listening',gateway.origin)
 for(const signal of ['SIGINT','SIGTERM'])process.once(signal,async()=>{await gateway.close();client.destroy()})
}
