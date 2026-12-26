// Create secrets on the operator's machine. Never replace existing credentials.
import { writeFileSync } from 'node:fs'
import webpush from 'web-push'
const [domain,email,mode='local']=process.argv.slice(2)
if(!/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/i.test(domain||'') ||
   !/^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email||'') ||
   !['local','provider'].includes(mode)) throw Error('Usage: node configure.js your.domain admin@email.domain [local|provider]')
const keys=webpush.generateVAPIDKeys()
const local=mode==='local'
const settings=[
  'DOMAIN='+domain,
  'VAPID_CONTACT=mailto:'+email,
  'VAPID_PRIVATE_KEY='+keys.privateKey,
  'VAPID_PUBLIC_KEY='+keys.publicKey,
  'SINGLE_MATCH=0',
  'AI_URL='+(local?'http://127.0.0.1:11434/v1/chat/completions':''),
  'AI_MODEL='+(local?'qwen2.5:3b':''),
  'AI_KEY='+(local?'local-only':'')
]
if(local)settings.push('COMPOSE_FILE=compose.yaml:compose.model.yaml','COMPOSE_PATH_SEPARATOR=:')
writeFileSync('.env',settings.join('\n')+'\n',{mode:0o600,flag:'wx'})
console.log(local?'Private configuration ready for Compose.':'Enter your provider endpoint, model and key privately in .env.')
