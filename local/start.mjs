import {bridge} from './bridge.mjs'
import {session} from './session.mjs'
import {createHash,randomBytes} from 'node:crypto'
import {createReadStream,existsSync,mkdtempSync,readdirSync,statSync} from 'node:fs'
import {join,resolve,dirname} from 'node:path'
import {spawn,execFileSync} from 'node:child_process'
import {once} from 'node:events'
import {createServer} from 'node:net'
import {setTimeout as sleep} from 'node:timers/promises'
import assert from 'node:assert/strict'
const send=globalThis.fetch
async function hash(file){
 const h=createHash('sha256')
 for await(const chunk of createReadStream(file))h.update(chunk)
 return h.digest('hex')
}
export async function exercise(base,key){
 const api=await bridge(async(system,data,grammar)=>{
  const prompt='<|im_start|>system\n'+system+'<|im_end|>\n<|im_start|>user\n'+data+'<|im_end|>\n<|im_start|>assistant\n'
  const r=await send(base+'/completion',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(4200),body:JSON.stringify({prompt,grammar,n_predict:grammar.includes(';')?32:18,temperature:0,stream:false})})
  if(!r.ok)throw Error('Local runtime HTTP '+r.status)
  return (await r.json()).content.trim()
 })
 try{await session(api)}finally{globalThis.fetch=send;api.close()}
}
async function main(){
 const file=resolve(process.env.USERPROFILE,"Downloads","Krikbuzz-Model-2c4f7d4fe6b5445a9f01a2f9854f81fd",'qwen.gguf')
 assert.equal(await hash("server.js"),"661183d33ce32fc5b196c77268337f0e5731cadb2d6a4f66af83dea5e800d883","C1 required")
 const before=await hash('ai.js')
 assert.equal(before,'a3cbdec8d13f265b3c577d507971d5f070722c51a6ac8f7385585cace59e890a','Batch B required')
 assert.equal(await hash(file),'74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db','Model integrity failed')
 console.log('Batch B and existing model verified')
 const work=import.meta.dirname
 const r=await send('https://api.github.com/repos/ggml-org/llama.cpp/releases/tags/b13368',{signal:AbortSignal.timeout(30000)})
 if(!r.ok)throw Error('GitHub release lookup HTTP '+r.status)
 const release=await r.json()
 const asset=release.assets.find(a=>/^llama-b\d+-bin-win-cpu-x64\.zip$/i.test(a.name))
 if(!asset||!/^sha256:[a-f0-9]{64}$/.test(asset.digest)||!asset.browser_download_url.startsWith('https://github.com/ggml-org/llama.cpp/releases/download/'))throw Error('No verified Windows x64 CPU release found')
 const zip=join(process.env.USERPROFILE,'Downloads','Krikbuzz-CPU-2f8c0e1ff47f4a728f22181fd406855e',asset.name)
 console.log(asset.name, Math.ceil(asset.size/1048576),'MiB')
 if(!existsSync(zip)||await hash(zip)!==asset.digest.slice(7)){
  execFileSync('curl.exe',['--fail','--location','--proto','=https','--retry','3','--max-time','480','-o',zip,asset.browser_download_url],{stdio:'inherit'})
 }
 assert.equal(await hash(zip),asset.digest.slice(7),'Runtime checksum mismatch')
 console.log('Runtime checksum verified')
 const dest=mkdtempSync(join(work,'cpu-'))
 execFileSync(join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'),['-NoProfile','-NonInteractive','-Command','Expand-Archive -LiteralPath $env:KB_ZIP -DestinationPath $env:KB_DEST -ErrorAction Stop'],{env:{...process.env,KB_ZIP:zip,KB_DEST:dest}})
 const exe=readdirSync(dest,{recursive:true}).find(f=>/(^|[\\/])llama-server\.exe$/i.test(f))
 assert(exe,'Server binary missing')
 const bin=join(dest,exe)
 const probe=createServer()
 probe.listen(0,'127.0.0.1');await once(probe,'listening')
 const port=probe.address().port
 await new Promise(done=>probe.close(done))
 const key=randomBytes(32).toString('hex'),base='http://127.0.0.1:'+port
 const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(SystemRoot|TEMP|TMP|PATH|WINDIR|USERPROFILE|LOCALAPPDATA)$/i.test(k)))
 env.LLAMA_API_KEY=key
 const child=spawn(bin,['-m',file,'--host','127.0.0.1','--port',String(port),'-t','4','-c','2048','-np','1','--api-key',key],{env,cwd:dirname(bin),stdio:['ignore','ignore','pipe']})
 let log='',error
 child.on('error',e=>error=e)
 child.stderr.on('data',d=>log=(log+d).slice(-1800))
 const closed=new Promise(done=>child.on('close',done))
 let stopping=false; const stop=()=>{stopping=true;if(child.exitCode===null)child.kill()}
 process.once('SIGINT',stop)
 try{
  let ready=false
  for(let i=0;i<180;i++){
   if(error)throw error
   if(child.exitCode!==null)throw Error('Runtime exited '+child.exitCode+' '+log.replaceAll(key,'[hidden]'))
   try{const s=await send(base+'/health',{headers:{Authorization:'Bearer '+key},redirect:'error',signal:AbortSignal.timeout(1000)})
    if(s.ok&&(await s.json()).status==='ok'){ready=true;break}
   }catch{}
   await sleep(500)
  }
  assert(ready,'Local model startup timeout')
  console.log('Local runtime ready. Starting persistent local app.')
  child.once('close',()=>{if(!stopping){process.exitCode=1;process.emit('SIGTERM')}})
  await exercise(base,key)
 }finally{
  stop();await closed;process.removeListener('SIGINT',stop)
  try{(await import('node:fs')).rmSync(dest,{recursive:true,maxRetries:3})}catch{}
  assert.equal(await hash('ai.js'),before)
  console.log('Runtime stopped. Original AI unchanged.')
 }
}
if(process.argv[1]&&resolve(process.argv[1])===import.meta.filename)main().catch(e=>{console.error(e.message);process.exitCode=1})
