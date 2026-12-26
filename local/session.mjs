import {join} from 'node:path'
import {mkdirSync,existsSync} from 'node:fs'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import assert from 'node:assert/strict'
export async function session({url,key}){
 const folder=join(process.env.LOCALAPPDATA,'KrikbuzzLive','C5-data')
 mkdirSync(folder,{recursive:true})
 const db=join(folder,'matches.db')
 const found=['','.cape','.oval'].filter(x=>existsSync(db+x))
 assert([0,3].includes(found.length),'Partial database set. Review before launch.')
 console.log(found.length?'Reopening local data':'Creating separate local data',folder)
 const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(SystemRoot|PATH|TEMP|TMP|WINDIR)$/i.test(k)))
 Object.assign(env,{DB_PATH:db,HOST:'127.0.0.1',PORT:'39761',AI_KEY:key,AI_MODEL:'local-qwen',AI_URL:url,AI_BATCH_ENABLE:'1',AI_REASONING_OFF:'1',REQUIRE_AI:'1'})
 const app=spawn(process.execPath,['server.js'],{env,stdio:['ignore','pipe','inherit']})
 const closed=once(app,'close')
 let stop=false,ws,timer
 const halt=()=>{stop=true;app.kill()}
 for(const sig of ['SIGINT','SIGTERM'])process.on(sig,halt)
 try{
 const base=await Promise.race([closed.then(()=>{throw Error('App exited during startup')}),new Promise((ok,no)=>{
 timer=setTimeout(()=>no(Error('App startup timeout')),20000)
 let text=''
 app.stdout.on('data',d=>{text=(text+d).slice(-500);const m=text.match(/Krikbuzz listening on (\d+)\s/);if(m)ok('http://127.0.0.1:'+m[1])})
 })])
 clearTimeout(timer)
 const get=async path=>{const r=await fetch(base+'/api/'+path,{signal:AbortSignal.timeout(5000)});assert(r.ok);return r.json()}
 assert.equal((await get('health')).status,'ok')
 const rooms=(await get('matches')).matches
 assert(rooms.length===3&&rooms.every(x=>x.ai))
 console.log('Room sequences',rooms.map(r=>r.id+'='+r.latest.seq).join(' '))
 const seq=rooms.find(x=>x.id==='demo').latest.seq
 console.log('PASS health and three AI-enabled rooms')
 ws=new WebSocket(base.replace('http:','ws:')+'/ws?matchId=demo&since='+seq)
 await new Promise((ok,no)=>{
 timer=setTimeout(()=>no(Error('No new live commentary within 35 seconds')),35000)
 ws.onerror=()=>no(Error('WebSocket error'))
 ws.onmessage=e=>{const x=JSON.parse(e.data);if(x.type==='commentary'&&x.seq>seq&&x.line){console.log('PASS live commentary',x.seq,x.line);ok()}}
 })
 clearTimeout(timer);ws.close()
 console.log('LOCAL APP READY',base+'/?match=demo','Separate persistent storage. Ctrl+C stops both processes.')
 await closed
 if(!stop)throw Error('App exited unexpectedly')
 }finally{
 clearTimeout(timer);ws?.close();halt();await closed.catch(()=>{})
 for(const sig of ['SIGINT','SIGTERM'])process.off(sig,halt)
 }
}
