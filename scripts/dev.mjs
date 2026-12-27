// Local-only application runner. No Cloudflare sign-in or remote AI binding is used.
import {createLocalRuntime} from './local-runtime.mjs'
import {fileURLToPath} from 'node:url'
import {resolve,join} from 'node:path'
import {readFileSync,existsSync} from 'node:fs'
import {parseEnv} from 'node:util'
const root=fileURLToPath(new URL('..',import.meta.url))
const config=JSON.parse(readFileSync(join(root,'wrangler.local.jsonc'),'utf8'))
const privateFile=join(root,'.dev.vars')
const privateValues=existsSync(privateFile)?parseEnv(readFileSync(privateFile,'utf8')):{}
const bindings={...config.vars}
for(const [key,value] of Object.entries(privateValues))if(/^(AI_|VAPID_|ADMIN_BOOTSTRAP$|ALLOW_LOCAL_AI$|CHAT_MAX_ATTEMPTS_PER_DAY$|KEEP_LIVE$)/.test(key))bindings[key]=value
const pos=process.argv.indexOf('--port')
const port=pos===-1?8787:Number(process.argv[pos+1])
if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid local port')
const mf=createLocalRuntime({
 root,port,name:config.name,compatibilityDate:config.compatibility_date,compatibilityFlags:config.compatibility_flags,
 persistencePath:resolve(root,'.wrangler/local-data-v5'),bindings
})
let stopping=false
async function stop(){if(stopping)return;stopping=true;await mf.dispose();process.exit(0)}
process.once('SIGINT',()=>void stop())
process.once('SIGTERM',()=>void stop())
try{
 const origin=(await mf.ready).origin
 console.log('Krikbuzz Live local application: '+origin)
 console.log('Local SQLite state is private. No remote Cloudflare AI binding; configure an authorized model privately if desired. Ctrl+C stops the local server.')
}catch(e){await mf.dispose();throw e}
