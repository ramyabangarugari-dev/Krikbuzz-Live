import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'
const root=fileURLToPath(new URL('..',import.meta.url))
const mode=process.argv[2]||'deploy'
if(!['deploy','dry','alias','alias-dry'].includes(mode))throw Error('Use deploy, dry, alias or alias-dry')
const cli=resolve(root,'node_modules/wrangler/bin/wrangler.js')
const config=resolve(root,mode.startsWith('alias')?'scripts/alias.wrangler.jsonc':'wrangler.jsonc')
const args=[cli,'deploy','--config',config,'--keep-vars']
if(mode==='dry'||mode==='alias-dry')args.push('--dry-run')
const result=spawnSync(process.execPath,args,{cwd:root,stdio:'inherit',env:{...process.env,WRANGLER_SEND_METRICS:'false'}})
if(result.status!==0)throw Error('Wrangler deployment step failed')
