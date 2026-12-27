import {setTimeout as delay} from 'node:timers/promises'
export const rooms=['demo','cape','oval']
export const channel=(room,prefix='krikbuzz-live')=>prefix+':'+room
export const asWs=url=>url.replace(/^http/,'ws')
export async function read(origin,path){
 for(let i=0;i<30;i++){
  const r=await fetch(origin+path,{signal:AbortSignal.timeout(10000),redirect:'error'})
  if(r.status===503){await delay(300);continue}
  if(!r.ok)throw Error('Origin HTTP '+r.status)
  return r.json()
 }
 throw Error('Origin catch-up pending')
}
export async function page(origin,room,cursor){return read(origin,'/api/matches/'+room+'/balls?since='+cursor+'&limit=1024')}
