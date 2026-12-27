import {createLocalRuntime} from '../scripts/local-runtime.mjs'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {readFileSync} from 'node:fs'
export async function boot({mockAI=false,seedHistory=0}={}){
 const dir=fileURLToPath(new URL('..',import.meta.url))
 let worker=readFileSync(join(dir,'worker.mjs'),'utf8')
 if(mockAI)worker=worker.replace('this.ctx=ctx;this.env=env',"this.ctx=ctx;this.env={...env,AI:{run:async(_,input)=>{const p=input.messages[0].content;return {response:p.startsWith('Moderate')?'ALLOW':p.startsWith('For each')?JSON.stringify(JSON.parse(input.messages[1].content).map(()=> '[A] faces [B]: [E].')):p.startsWith('Select three')?'[0,1,2]':'unknown'}}}}")
 // Inject fixture creation only in the disposable test runtime, never the packaged Worker.
 if(seedHistory){
  if(!Number.isSafeInteger(seedHistory)||seedHistory<1||seedHistory>10000)throw Error('Invalid test fixture count')
  worker=worker.replace("  if(p==='/api/health'){",`  if(p==='/api/test-seed'){
    if(this.head())throw Error('Already seeded')
    const anchor=Date.now()
    this.sync(anchor-(${seedHistory}-1)*period)
    while(this.sync(anchor)){}
    await this.schedule()
    return json({seq:this.head().seq})
   }
  if(p==='/api/health'){`)
 }
 const mf=createLocalRuntime({root:dir,workerSource:worker,bindings:{KEEP_LIVE:'true',AI_BATCH_GROUPS:'2'}})
 const origin=(await mf.ready).origin
 if(seedHistory){
  const r=await fetch(origin+'/api/test-seed')
  if(!r.ok||(await r.json()).seq!==seedHistory){await mf.dispose();throw Error('Test history preparation failed')}
 }
 return {origin,dispose:()=>mf.dispose()}
}
