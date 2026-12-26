import {DatabaseSync,backup} from 'node:sqlite'
import {join} from 'node:path'
import {mkdirSync,mkdtempSync,writeFileSync,rmSync,readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const base='http://127.0.0.1:39761'
const root=join(process.env.LOCALAPPDATA,'KrikbuzzLive')
const get=async path=>{const r=await fetch(base+'/api/'+path,{redirect:'error',signal:AbortSignal.timeout(5000)});assert(r.ok,path);return r.json()}
assert.equal((await get('health')).status,'ok')
const rooms=(await get('matches')).matches
assert.deepEqual(rooms.map(x=>x.id).sort(),['cape','demo','oval'])
const dir=mkdtempSync(join(root,'Backup-'))
console.log('Private backup folder',dir)
const results={}
const digest=f=>createHash('sha256').update(readFileSync(f)).digest('hex')
async function save(id){
 const name='matches.db'+(id==='demo'?'':'.'+id)
 const file=join(dir,name),test=file+'.restore'
 const db=new DatabaseSync(join(root,'C5-data',name),{readOnly:true})
 try{await backup(db,file)}finally{db.close()}
 const copy=new DatabaseSync(file,{readOnly:true})
 try{await backup(copy,test)
 const restored=new DatabaseSync(test,{readOnly:true})
 try{
 assert.equal(restored.prepare('PRAGMA integrity_check').get().integrity_check,'ok')
 const tables=copy.prepare("select name from sqlite_master where type='table'").all()
 for(const {name} of tables){
 const q='SELECT count(*) AS n FROM "'+name.replaceAll('"','""')+'"'
 assert.equal(restored.prepare(q).get().n,copy.prepare(q).get().n)
 }
 const q='select seq,game,body from balls order by seq'
 const a=copy.prepare(q).all(),b=restored.prepare(q).all()
 assert(a.length>0&&a.length===b.length)
 assert.equal(createHash('sha256').update(JSON.stringify(a)).digest('hex'),createHash('sha256').update(JSON.stringify(b)).digest('hex'))
 const seq=b.at(-1).seq
 assert(seq>=rooms.find(x=>x.id===id).latest.seq)
 results[id]={seq,tables:tables.length,rows:b.length,hash:digest(file)}
 console.log('PASS backup and isolated restore',id,'rows',b.length,'latest',seq)
 }finally{restored.close()}
 }finally{copy.close();for(const ext of ['','-wal','-shm'])rmSync(test+ext,{force:true})}
}
async function load(){
const origin = base
const server = origin
  ? null
  : spawn(process.execPath, ['server.js'], {
      env: { ...process.env, PORT: '0', DB_PATH: ':memory:', AI_KEY: '' },
    })
const sockets = []
try {
  let url = origin
  if (!url) {
    const [line] = await once(server.stdout, 'data')
    url = 'http://127.0.0.1:' + line.toString().trim().split(' ').at(-1)
  }
  const {matches}=await (await fetch(url+'/api/matches')).json()
  const last=matches.find(m=>m.id==='demo').latest.seq
  const times=[], seen=new Map()
  let readyCount=0, high=last, first=Infinity, replayed=0, resumed=false
  // Start a fresh six-ball observation window only after all sockets are ready.
  await Promise.all(Array.from({length:51},(_,i)=>new Promise((resolve,reject)=>{
    let cursor=last, received=0, reconnect=false
    const timer=setTimeout(()=>reject(Error('Client timeout '+i)),40000)
    function connect(){
      const ws=new WebSocket(url.replace(/^http/,'ws')+'/ws?matchId=demo&since='+cursor)
      sockets.push(ws)
      let live=false
      ws.onerror=()=>reject(Error('Socket error '+i))
      ws.onmessage=e=>{
        const b=JSON.parse(e.data)
        if(b.type==='ready'){
          live=true
          if(reconnect)resumed=true
          else {
            high=Math.max(high,cursor)
            if(++readyCount===51)first=high+1
          }
          return
        }
        if(b.type!=='ball')return
        if(b.seq!==cursor+1)return reject(Error('Sequence gap or duplicate '+i))
        cursor=b.seq
        // Ignore any delivery already observed by another socket during setup.
        high=Math.max(high,b.seq)
        if(b.seq<first || received===6)return
        if(i===50){
          if(!live)replayed++
          if(!reconnect){
            reconnect=true
            ws.close()
            setTimeout(connect,5600)
            return
          }
          if(!live)return
        }else{
          if(!live)return reject(Error('Unexpected replay during measurement'))
          times.push(Date.now()-b.at)
          seen.set(b.seq,(seen.get(b.seq)||0)+1)
          if(++received<6)return
        }
        clearTimeout(timer)
        ws.close()
        resolve()
      }
    }
    connect()
  })))
  console.log({continuousClients:50,live:times.length,reconnectClients:1,replayed,
    resumed,origin:url,maxLiveMs:Math.max(...times)})
  results.live={clients:50,received:times.length,replayed,resumed,maxLiveMs:Math.max(...times)}
  assert.ok(resumed&&replayed>0,'Reconnect did not recover a missing ball')
  assert.equal(seen.size,6)
  for(const count of seen.values())assert.equal(count,50)
  assert.ok(Math.min(...times)>=0&&Math.max(...times)<1000,'Check clock sync and latency')
} finally {
  for (const s of sockets) s.close()
  server?.kill()
}
}
const checks=await Promise.allSettled([load(),...rooms.map(x=>save(x.id)),get('readiness')])
results.failures=[]
checks.forEach((r,i)=>{if(r.status==='rejected'){const item=[['live',...rooms.map(x=>x.id),'readiness'][i],r.reason.message.slice(0,150)];results.failures.push(item);console.log('REVIEW',...item)}})
writeFileSync(join(dir,'report.json'),JSON.stringify(results,null,2))
if(results.failures.length)process.exitCode=1
else console.log('PASS D | three restored copies, readiness, live delivery and reconnect')
