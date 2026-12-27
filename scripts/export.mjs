import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {setTimeout as delay} from 'node:timers/promises'
const origin=new URL(process.argv[2]||'https://live.krikbuzzsports.workers.dev').origin
const from=Number(process.argv[3]||0)
assert(Number.isSafeInteger(from)&&from>=0)
const folder=resolve('backups','deliveries-'+new Date().toISOString().replace(/[:.]/g,'-'))
const request=async path=>{for(let i=0;i<40;i++){const r=await fetch(origin+path,{signal:AbortSignal.timeout(12000)});if(r.status===503){await delay(300);continue}assert(r.ok);return r.json()}throw Error('Catch-up pending')}
const {matches}=await request('/api/matches'),head=Math.min(...matches.map(m=>m.latest.seq))
const result={format:1,origin,requestedSince:from,through:head,rooms:{}}
for(const id of ['demo','cape','oval']){
 const list=[];let cursor=from
 while(cursor<head){
  const page=await request('/api/matches/'+id+'/balls?since='+cursor+'&limit=1024')
  if(!page.balls.length)throw Error('Missing retained delivery')
  for(const b of page.balls){
   if(b.seq>head)break
   if(list.length)assert.equal(b.seq,list.at(-1).seq+1)
   list.push(b);cursor=b.seq
  }
  await delay(150)
 }
 result.rooms[id]=list
 console.log('Exported',id,list.length)
}
mkdirSync(folder,{recursive:true})
const bytes=JSON.stringify(result)
writeFileSync(join(folder,'deliveries.json'),bytes)
writeFileSync(join(folder,'SHA256.txt'),createHash('sha256').update(bytes).digest('hex')+'\n')
console.log('Private export:',folder)
