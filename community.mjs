import {nameOK,handleOK,passOK,emailOK} from './public/rules.js'
import {moderate} from './cloud-ai.mjs'
async function passwordCode(password,salt){
 const enc=new TextEncoder()
 let bytes=enc.encode(password)
 for(let i=0;i<6;i++){
  const key=await crypto.subtle.importKey('raw',bytes,'PBKDF2',false,['deriveBits'])
  bytes=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:enc.encode(salt+'/'+i),iterations:100000},key,256)
 }
 return 'v2:'+salt+':'+await hash(new Uint8Array(bytes).join(','))
}
const reply=(x,status=200,cookie)=>Response.json(x,{status,headers:{'cache-control':'no-store',...(cookie?{'set-cookie':'fan='+cookie+'; Path=/; SameSite=Strict; Secure; HttpOnly; Max-Age='+(cookie==='gone'?0:3600)}:{})}})
const fail=(error,status=400)=>reply({error},status)
const hash=async x=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(x))),n=>n.toString(16).padStart(2,'0')).join('')
export async function sessionUser(req,sql){
 const token=await hash(req.headers.get('x-fan')||'')
 return sql("SELECT s.uid,f.name,h.handle,coalesce(r.role,'fan') role FROM sessions s JOIN fans f ON f.id=s.uid JOIN handles h ON h.uid=f.id LEFT JOIN roles r ON r.uid=s.uid WHERE s.token=? AND s.expires>?",token,Date.now())[0]
}
export async function fanId(req,sql){return (await sessionUser(req,sql))?.uid}
export async function promote(req,ctx,sql){
 const body=await req.json().catch(()=>null)
 const identifier=String(body?.identifier||'').trim().toLowerCase()
 const user=sql('SELECT uid FROM handles WHERE handle=? UNION SELECT uid FROM emails WHERE email=?',identifier,identifier)
 if(user.length!==1)return fail('Account not found',404)
 ctx.storage.transactionSync(()=>{
  sql("INSERT INTO roles VALUES(?,?) ON CONFLICT(uid) DO UPDATE SET role=excluded.role",user[0].uid,'admin')
  sql('DELETE FROM sessions WHERE uid=?',user[0].uid)
 })
 return reply({ok:true})
}
export function init(sql){
 sql('CREATE TABLE IF NOT EXISTS handles(handle TEXT PRIMARY KEY,uid INTEGER UNIQUE)')
 sql('CREATE TABLE IF NOT EXISTS emails(email TEXT PRIMARY KEY,uid INTEGER UNIQUE)')
 sql("CREATE TABLE IF NOT EXISTS roles(uid INTEGER PRIMARY KEY,role TEXT CHECK(role IN ('fan','admin')))")


 sql('CREATE TABLE IF NOT EXISTS fans(id INTEGER PRIMARY KEY,name TEXT,code TEXT UNIQUE)')
 sql('CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,uid INTEGER,expires INTEGER)')
 sql('CREATE TABLE IF NOT EXISTS publicchat(id INTEGER PRIMARY KEY,room TEXT,uid INTEGER,name TEXT,text TEXT,at INTEGER)')
 sql('CREATE TABLE IF NOT EXISTS attempts(uid INTEGER,at INTEGER)')
 sql('CREATE TABLE IF NOT EXISTS auth_limits(bucket TEXT PRIMARY KEY,until INTEGER NOT NULL,count INTEGER NOT NULL)')
 sql('CREATE INDEX IF NOT EXISTS auth_limits_expiry ON auth_limits(until)')
 sql('CREATE INDEX IF NOT EXISTS chat_room ON publicchat(room,id)')
 sql('CREATE INDEX IF NOT EXISTS attempts_at ON attempts(at)')
}
export async function community(req,ctx,env,sql,room){
 const u=new URL(req.url),op=room?'chat':u.pathname.slice(10)
 if(room&&req.method==='GET'){
  const after=Number(u.searchParams.get('after')||0)
  if(!Number.isSafeInteger(after)||after<0)return fail('Invalid cursor')
  const rows=sql('SELECT * FROM publicchat WHERE room=? AND id>? ORDER BY id '+(after?'ASC':'DESC')+' LIMIT 100',room,after)
  return reply({messages:after?rows:rows.reverse()})
 }
 if(req.method!==(op==='me'?'GET':'POST'))return fail('Unsupported method',405)
 const token=await hash(req.headers.get('x-fan')||'')
 const lookup=()=>sql('SELECT f.id,f.name FROM sessions s JOIN fans f ON f.id=s.uid JOIN handles h ON h.uid=f.id WHERE s.token=? AND s.expires>?',token,Date.now())[0]
 const body=req.method==='POST'?await req.json().catch(()=>null):{}
 if(!body||typeof body!=='object')return fail('Invalid form')
 const profile=(f,tokenValue)=>({user:{id:f.id,name:f.name,role:sql('SELECT role FROM roles WHERE uid=?',f.id)[0]?.role||'fan',handle:sql('SELECT handle FROM handles WHERE uid=?',f.id)[0]?.handle},token:tokenValue})
 if(op==='signup'||op==='login'){
  const signup=op==='signup'
  const suppliedHandle=typeof body.handle==='string'?body.handle:''
  const email=typeof body.email==='string'?body.email.trim().toLowerCase():''
  const loginId=typeof body.identifier==='string'?body.identifier.trim().toLowerCase():email||suppliedHandle.trim().toLowerCase()
  if(signup&&((suppliedHandle&&!handleOK(suppliedHandle))||(email&&!emailOK(email))||(!email&&!suppliedHandle)))return fail('Enter a valid email or username.')
  if(!signup&&!handleOK(loginId)&&!emailOK(loginId))return fail('Enter a valid email or username.')
  const sid=crypto.randomUUID()+crypto.randomUUID(),digest=await hash(sid)
  let handle=suppliedHandle.toLowerCase()||('fan-'+crypto.randomUUID().slice(0,16))
  let existing
  if(!signup){
   existing=sql('SELECT f.code,h.handle FROM fans f JOIN handles h ON h.uid=f.id LEFT JOIN emails e ON e.uid=f.id WHERE h.handle=? OR e.email=?',loginId,loginId)[0]
   handle=existing?.handle||handle
  }
  let code
  if(signup){
   if(!nameOK(body.name))return fail('Choose a display name up to 40 characters.')
   if(!passOK(body.password))return fail('Use 8+ characters with uppercase, lowercase, a number and a symbol.')
   const name=body.name.trim()
   code=await passwordCode(body.password,crypto.randomUUID())
   if(sql('SELECT uid FROM handles WHERE handle=?',handle).length||email&&sql('SELECT uid FROM emails WHERE email=?',email).length)return fail('Account already exists',409)
   ctx.storage.transactionSync(()=>{
    const [created]=sql('INSERT INTO fans(name,code) VALUES(?,?) RETURNING id',name,code)
    sql('INSERT INTO handles VALUES(?,?)',handle,created.id)
    if(email)sql('INSERT INTO emails VALUES(?,?)',email,created.id)
   })
  }else if(existing&&!existing.code.startsWith('v2:')){
   if(!/^[0-9a-f]{64}$/.test(body.proof||''))return fail('Check your username and password',401)
   const encoder=new TextEncoder()
   const material=await crypto.subtle.importKey('raw',encoder.encode(body.proof),'PBKDF2',false,['deriveBits'])
   const derived=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:encoder.encode('kb-public-v1/'+handle),iterations:100000},material,256)
   code=await hash(new Uint8Array(derived).join(','))
  }else{
   if(typeof body.password!=='string'||!body.password||body.password.length>128)return fail('Check your username and password',401)
   code=await passwordCode(body.password,existing?.code.split(':')[1]||crypto.randomUUID())
  }
  const fan=sql('SELECT f.id,f.name FROM fans f JOIN handles h ON h.uid=f.id WHERE h.handle=? AND f.code=?',handle,code)[0]
  if(!fan)return fail('Check your username and password',401)
  sql('DELETE FROM sessions WHERE token=? OR expires<=?',token,Date.now())
  sql('INSERT INTO sessions VALUES(?,?,?)',digest,fan.id,Date.now()+3600000)
  return reply(profile(fan,sid),200,sid)
 }
 if(op==='logout'){
  const f=lookup()
  if(f&&typeof body.endpoint==='string'){
   sql('DELETE FROM push_subscriptions WHERE uid=? AND endpoint=?',f.id,body.endpoint)
   sql('DELETE FROM push_outbox WHERE uid=? AND endpoint=?',f.id,body.endpoint)
  }
  sql('DELETE FROM sessions WHERE token=?',token);return reply({},200,'gone')
 }
 const fan=lookup()
 if(!fan&&op==='me')return reply(null)
 if(!fan)return fail('Please sign in',401)
 if(op==='me')return reply(profile(fan,req.headers.get('x-fan')))
 if(op!=='chat')return fail('Unavailable',404)
 if(req.headers.has('X-Profile')&&req.headers.get('X-Profile')!==String(fan.id))return fail('Profile changed. Refresh first.',409)
 const text=typeof body.text==='string'?body.text.normalize('NFKC').replace(/\p{Cf}/gu,'').trim():''
 if(!text||text.length>300||/[\x00-\x1f\x7f]/.test(text))return fail('Use 1–300 characters')
 const now=Date.now()
 sql('DELETE FROM attempts WHERE at<?',now-86400000)
 if(sql('SELECT count(*) n FROM attempts')[0].n>=Number(env.CHAT_MAX_ATTEMPTS_PER_DAY||250))return fail('Daily moderation capacity reached',429)
 if(sql('SELECT count(*) n FROM attempts WHERE uid=? AND at>?',fan.id,now-10000)[0].n>=5)return fail('Please wait 10 seconds',429)
 sql('INSERT INTO attempts VALUES(?,?)',fan.id,now)
 if(/\b(idiot|moron|stupid|loser)\b|https?:|www\.|@|\d{8}/i.test(text))return fail('Blocked by local moderation',422)
 const verdict=await moderate(env,text,sql)
 if(verdict==='BLOCK')return fail('Blocked by moderation',422)
 if(verdict!=='ALLOW')return fail('Moderation unavailable. Message not posted.',503)
 if(!lookup())return fail('Session expired',401)
 const [message]=sql('INSERT INTO publicchat(room,uid,name,text,at) VALUES(?,?,?,?,?) RETURNING *',room,fan.id,fan.name,text,Date.now())
 for(const s of ctx.getWebSockets("community-"+room)){try{s.send(JSON.stringify({type:'chat',message}))}catch{}}
 return reply({message})
}
