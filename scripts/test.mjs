import {spawnSync} from 'node:child_process'
import {readdirSync} from 'node:fs'
function run(file,args=[]){
 const r=spawnSync(process.execPath,[file,...args],{stdio:'inherit'})
 if(r.status!==0)throw Error('Verification failed: '+file)
}
for(const file of [...readdirSync('.').filter(x=>/\.(mjs|js)$/.test(x)),...readdirSync('public').filter(x=>x.endsWith('.js')).map(x=>'public/'+x)])run('--check',[file])
for(const file of ['rules-test.mjs','questions.mjs','short-test.mjs','flow.mjs','verify.mjs','tests/contract.mjs','tests/security-ai.mjs','tests/ai-recovery.mjs','tests/push.mjs','tests/realtime.mjs','tests/long-replay.mjs'])run(file)
console.log('KRIKBUZZ LIVE VERIFICATION PASSED')
