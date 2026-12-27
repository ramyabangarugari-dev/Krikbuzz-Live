// Interactive, local-first setup. No subscription, account, repository or cloud plan is created.
import {spawnSync} from 'node:child_process'
import {createInterface} from 'node:readline/promises'
import {existsSync,readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
const root=fileURLToPath(new URL('..',import.meta.url))
process.chdir(root)
if(Number(process.versions.node.split('.')[0])<24)throw Error('Node.js 24 or newer is required')
const rl=createInterface({input:process.stdin,output:process.stdout})
const ask=async q=>(await rl.question(q)).trim()
function run(executable,args,{input}={}){
 const r=spawnSync(executable,args,{cwd:root,stdio:input===undefined?'inherit':['pipe','inherit','inherit'],...(input===undefined?{}:{input}),env:{...process.env,WRANGLER_SEND_METRICS:'false'}})
 if(r.status!==0)throw Error('Step failed: '+executable+' '+args[0])
}
function npm(args){
 // Only fixed, non-secret argument arrays are sent through cmd on Windows.
 if(process.platform==='win32')run('cmd.exe',['/d','/s','/c','npm '+args.join(' ')])
 else run('npm',args)
}
const wrangler=resolve(root,'node_modules/wrangler/bin/wrangler.js')
function lockedDependencyMatches(prefix,name){
 try{
  const lock=JSON.parse(readFileSync(resolve(root,prefix,'package-lock.json'),'utf8'))
  const installed=JSON.parse(readFileSync(resolve(root,prefix,'node_modules',name,'package.json'),'utf8'))
  return installed.version===lock.packages['node_modules/'+name]?.version
 }catch{return false}
}
const cf=(args,opts)=>run(process.execPath,[wrangler,...args],opts)
const put=(key,value)=>cf(['secret','put',key,'--config','wrangler.jsonc'],{input:value+'\n'})
try{
 console.log('\nKRIKBUZZ LIVE — SETUP AND VERIFICATION\n1. Verify and start locally\n2. Verify only\n3. Verify then update existing Cloudflare deployment (administrator approval required)\n')
 const mode=process.argv[2]||await ask('Choose 1, 2 or 3: ')
 if(!['1','2','3'].includes(mode))throw Error('No operation selected')
 if(!existsSync(wrangler)||!lockedDependencyMatches('.','miniflare')||!lockedDependencyMatches('.','wrangler'))npm(['ci','--ignore-scripts'])
 if(!lockedDependencyMatches('relay','redis'))npm(['ci','--prefix','relay','--ignore-scripts'])
 npm(['test']);npm(['run','test:relay']);npm(['run','deploy','--','dry']);npm(['run','deploy','--','alias-dry'])
 console.log('Core local tests and both build checks passed. Relay transport: '+(process.env.REDIS_URL?'configured Redis':'local test bus (not actual Redis)'))
 if(mode==='1'){rl.close();npm(['run','dev']);process.exit(0)}
 if(mode==='2'){console.log('No deployment or account changes performed.');process.exit(0)}
 console.log('Checking for high-severity dependency vulnerabilities before any cloud update.')
 npm(['audit','--audit-level=high']);npm(['audit','--prefix','relay','--audit-level=high'])
 console.log('Cloudflare deployment targets the existing backend. Confirm this is the authorized project account.')
 cf(['whoami'])
 if(await ask('Administrator: confirm the account is the intended project account on the Free plan (type FREE): ')!=='FREE')throw Error('Deployment cancelled; no cloud changes made')
 if(await ask('Update existing Worker krikbuzz-live-9e07c040c5? (type UPDATE): ')!=='UPDATE')throw Error('Deployment cancelled')
 npm(['run','deploy'])
 // Optional provider configuration. The operator confirms existing free quota, never enables billing.
 if((await ask('Configure already-authorized free AI fallback now? [y/N]: ')).toLowerCase()==='y'){
  const url=await ask('Existing provider HTTPS completion endpoint: ')
  const parsed=new URL(url)
  if(parsed.protocol!=='https:'||parsed.username||parsed.password||parsed.search||parsed.hash)throw Error('Use a plain HTTPS endpoint')
  const model=await ask('Model ID enabled on that account: ')
  if(!/^[a-zA-Z0-9_.:/-]{1,150}$/.test(model))throw Error('Invalid model ID')
  const tokens=Number(await ask('Conservative application token budget per UTC day (below verified free limit): '))
  const calls=Number(await ask('Conservative request budget per UTC day (below verified free limit): '))
  if(!Number.isSafeInteger(tokens)||tokens<1||tokens>10000000||!Number.isSafeInteger(calls)||calls<1||calls>100000)throw Error('Invalid budgets')
  if(await ask('Confirm provider is authorized, has no paid usage enabled, and these limits fit its allowance (type FREE): ')!=='FREE')throw Error('Fallback configuration cancelled')
  // Wrangler takes the credential via its own private interactive prompt.
  console.log('Enter the existing API key only at the Wrangler secret prompt. Do not share or commit it.')
  await rl.pause()
  cf(['secret','put','AI_FALLBACK_KEY','--config','wrangler.jsonc'])
  rl.resume()
  put('AI_FALLBACK_URL',url);put('AI_FALLBACK_MODEL',model);put('AI_EXTERNAL_TOKEN_BUDGET',String(tokens));put('AI_EXTERNAL_CALL_BUDGET',String(calls))
 }
 if((await ask('Configure new device push keys? Only choose yes if none exist (y/N): ')).toLowerCase()==='y'){
  const contact=await ask('Administrator contact (mailto: address): ')
  if(!/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact))throw Error('Invalid contact')
  const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify'])
  const pub=Buffer.from(await crypto.subtle.exportKey('raw',pair.publicKey)).toString('base64url')
  const jwk=await crypto.subtle.exportKey('jwk',pair.privateKey)
  put('VAPID_PUBLIC_KEY',pub);put('VAPID_PRIVATE_KEY',jwk.d);put('VAPID_CONTACT',contact)
  console.log('New notification keys configured without displaying the private key.')
 }
 if((await ask('Is the branded live alias missing and should it be created? [y/N]: ')).toLowerCase()==='y')npm(['run','deploy','--','alias'])
 npm(['run','verify:live','--','https://live.krikbuzzsports.workers.dev','50'])
 console.log('Cloud update and public sampled tests completed. Complete the phone, AI capacity and repository checklist in docs/ADMINISTRATOR.md.')
}finally{rl.close()}
