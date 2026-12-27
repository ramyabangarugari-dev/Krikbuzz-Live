import {WebSocket} from 'ws'
import {createClient} from 'redis'
import {rooms,channel,asWs,read,page} from './common.mjs'
import {fileURLToPath} from 'node:url'
export function startPublisher({origin,publish,prefix='krikbuzz-live'}){
 origin=new URL(origin).origin
 let stopped=false
 const links=new Map()
 const follow=async(room,state)=>{
  if(stopped)return
  try{
   if(state.cursor===undefined)state.cursor=(await read(origin,'/api/matches')).matches.find(r=>r.id===room).latest.seq
   if(stopped)return
   const ws=new WebSocket(asWs(origin)+'/ws?matchId='+room+'&since='+state.cursor,{handshakeTimeout:10000})
   links.set(room,ws)
   let queue=Promise.resolve()
   ws.on('message',raw=>{
    queue=queue.then(async()=>{
     const m=JSON.parse(raw)
     if(m.type==='catchup'){
      while(state.cursor<m.seq&&!stopped){
       const data=await page(origin,room,state.cursor)
       if(data.reset||!data.balls.length)throw Error('Origin replay unavailable')
       for(const ball of data.balls){await publish(channel(room,prefix),JSON.stringify(ball));state.cursor=ball.seq}
      }
      ws.close();return
     }
     if(m.type==='reset'){await publish(channel(room,prefix),JSON.stringify(m));state.cursor=m.seq;ws.close();return}
     if(m.type==='ready')return
     if(m.type==='ball'){
      if(m.seq<=state.cursor)return
      if(m.seq!==state.cursor+1)throw Error('Origin sequence gap')
     }
     await publish(channel(room,prefix),JSON.stringify(m))
     if(m.type==='ball')state.cursor=m.seq
    }).catch(()=>ws.terminate())
   })
   ws.on('error',()=>ws.terminate())
   ws.on('close',()=>{queue.finally(()=>{if(!stopped)setTimeout(()=>follow(room,state),750)})})
  }catch{if(!stopped)setTimeout(()=>follow(room,state),1500)}
 }
 for(const room of rooms)follow(room,{})
 return ()=>{stopped=true;for(const ws of links.values())ws.terminate()}
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const origin=process.env.MATCH_ORIGIN
 if(!origin||!process.env.REDIS_URL)throw Error('Set MATCH_ORIGIN and REDIS_URL')
 const client=createClient({url:process.env.REDIS_URL,disableOfflineQueue:true})
 client.on('error',()=>console.error('Redis publisher unavailable'))
 await client.connect()
 const stop=startPublisher({origin,publish:(c,m)=>client.publish(c,m),prefix:process.env.KRIK_CHANNEL})
 console.log('Krikbuzz Live publisher connected')
 for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>{stop();client.destroy()})
}
