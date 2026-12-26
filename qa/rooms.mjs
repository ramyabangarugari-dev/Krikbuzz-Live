import {spawn} from 'node:child_process'
import {once} from 'node:events'
import assert from 'node:assert/strict'
const child=spawn(process.execPath,['--input-type=module','-e',`
globalThis.fetch=async (_,o)=>{
 const [system,user]=JSON.parse(o.body).messages
 const data=JSON.parse(user.content)
 let content='0,1,2'
 if(system.content.includes('one-line')){
   if(Array.isArray(data)){
     console.log('GROUP',data.length)
     content=JSON.stringify(data.map(({id})=>({id,style:'a'})).reverse())
   }else content='{batter} faces {bowler} - {event}!'
 }
 return Response.json({choices:[{message:{content}}]})
}
await import('./server.js')`],{env:{...process.env,AI_KEY:'mock',AI_MODEL:'mock',AI_URL:'https://mock.invalid',AI_BATCH_ENABLE:'1',PORT:'0',DB_PATH:':memory:',HOST:'127.0.0.1'},stdio:['ignore','pipe','inherit']})
const closed=once(child,'close'),sockets=[]
let output=''
child.stdout.on('data',x=>{output+=x})
try{
 const until=Date.now()+15000
 while(!output.includes('listening on')&&Date.now()<until&&child.exitCode===null)await new Promise(r=>setTimeout(r,30))
 const port=output.match(/listening on (\d+)/)[1]
 await Promise.all(['demo','cape','oval'].map(async id=>{
  const url='http://127.0.0.1:'+port+'/api/matches/'+id+'/balls'
  const last=(await (await fetch(url)).json()).balls.at(-1).seq
  const socket=new WebSocket('ws://127.0.0.1:'+port+'/ws?matchId='+id+'&since='+last)
  sockets.push(socket)
  await new Promise((resolve,reject)=>{
   const t=setTimeout(()=>reject(Error('No matching commentary for '+id)),13000)
   const balls=new Map()
   socket.onerror=()=>reject(Error('Socket error'))
   socket.onmessage=e=>{
    const b=JSON.parse(e.data)
    if(b.type==='ball')balls.set(b.seq,b)
    if(b.type==='commentary'&&balls.has(b.seq)){
      const row=balls.get(b.seq)
      assert.equal(b.line,row.batter+' faces '+row.bowler+' - '+row.commentary.split(' · ').slice(1).join(' · ')+'!')
      console.log('PASS paired ball and commentary',id,b.seq)
      clearTimeout(t);resolve()
    }
   }
  })
 }))
 console.log(output.trim())
 console.log('PASS three room commentary')
}finally{for(const ws of sockets)ws.close();child.kill();await closed}
