// Read-only Cloudflare SQLite export. Keep the resulting snapshot private.
import {mkdirSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {resolve,join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
const [account,namespace,bookmark]=process.argv.slice(2)
const token=process.env.CLOUDFLARE_API_TOKEN
if(!/^[a-f0-9]{32}$/i.test(account||'')||!namespace||!token)throw Error('Pass account ID and Durable Object namespace ID; set private CLOUDFLARE_API_TOKEN.')
if(bookmark&&!/^[a-f0-9-]+$/i.test(bookmark))throw Error('Invalid bookmark')
const u=new URL('https://api.cloudflare.com/client/v4/accounts/'+account+'/workers/durable_objects/namespaces/'+encodeURIComponent(namespace)+'/export')
u.searchParams.set('durable_object_name','viewer')
if(bookmark)u.searchParams.set('bookmark',bookmark)
let response
for(let n=0;n<5;n++){
 response=await fetch(u,{headers:{authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(120000)})
 if([409,503].includes(response.status)){await delay(3000);continue}
 break
}
if(!response?.ok)throw Error('Snapshot export failed: HTTP '+response?.status)
const bytes=Buffer.from(await response.arrayBuffer())
if(bytes.subarray(0,2).toString()!=='PK'||bytes.includes(Buffer.from('INCOMPLETE.txt'))||!bytes.includes(Buffer.from('BOOKMARK.txt')))throw Error('Cloudflare export is incomplete or not a ZIP')
const folder=resolve('backups','cloud-'+new Date().toISOString().replace(/[:.]/g,'-'))
mkdirSync(folder,{recursive:true,mode:0o700})
writeFileSync(join(folder,'storage.zip'),bytes,{flag:'wx',mode:0o600})
writeFileSync(join(folder,'SHA256.txt'),createHash('sha256').update(bytes).digest('hex')+'\n',{flag:'wx',mode:0o600})
console.log('Private full database backup:',folder)
