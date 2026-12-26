import {spawnSync} from 'node:child_process'
import {mkdtempSync,cpSync,rmSync,readdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
const root=mkdtempSync(join(tmpdir(),'Krikbuzz-G-'))
const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(PATH|SystemRoot|windir|TEMP|TMP|TMPDIR|ComSpec|PATHEXT)$/i.test(k)))
function run(args,re){
 const r=spawnSync(process.execPath,args,{cwd:root,env,encoding:'utf8',timeout:120000})
 if(r.status!==0||!re.test(r.stdout)){console.error(r.stdout.slice(-1500),r.stderr.slice(-1200));throw Error('Failed '+args.join(' '))}
 console.log('PASS',re.source)
}
try{
 for(const f of readdirSync('.').filter(f=>f.endsWith('.js')||['package.json','test','public','node_modules'].includes(f)))cpSync(f,join(root,f),{recursive:true})
 for(const f of readdirSync('qa'))cpSync(join('qa',f),join(root,f))
 run(['--test','--test-reporter=tap','test/*.test.js'],/^# pass 58$/m)
 run(['--test','--test-reporter=tap',...readdirSync('qa').filter(x=>!/^(bench567|broader|extended|rooms|http)/.test(x))],/^# pass 184$/m)
 run(['bench567.mjs','./ai.js'],/cases: 24, pass: 24/)
 run(['broader.mjs'],/n: 18, bad: 0/)
 run(['extended.mjs'],/Review flags: 0/)
 run(['http.mjs'],/PASS HTTP batch/)
 run(['rooms.mjs'],/PASS three room commentary/)
}finally{rmSync(root,{recursive:true,force:true,maxRetries:4})}
