// RFC 8291 aes128gcm and RFC 8292 VAPID. No subscription endpoint may be arbitrary.
const enc=new TextEncoder()
const b64=x=>Buffer.from(x).toString('base64url')
const from64=x=>Buffer.from(x,'base64url')
const join=(...parts)=>Buffer.concat(parts.map(x=>Buffer.from(x)))
export function validSubscription(s){
 try{
  const u=new URL(s.endpoint)
  return u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&!u.hash&&u.href.length<=2048&&
   (['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com','push.services.mozilla.com'].includes(u.hostname)||u.hostname.endsWith('.notify.windows.com'))&&
   from64(s.keys.auth).length===16&&from64(s.keys.p256dh).length===65&&from64(s.keys.p256dh)[0]===4
 }catch{return false}
}
export function configured(env){
 return !!(env.VAPID_PUBLIC_KEY&&env.VAPID_PRIVATE_KEY&&/^mailto:[^\s@]+@[^\s@]+$/.test(env.VAPID_CONTACT||'')&&from64(env.VAPID_PUBLIC_KEY).length===65&&from64(env.VAPID_PRIVATE_KEY).length===32)
}
const hkdf=async(key,salt,info,length)=>{
 const k=await crypto.subtle.importKey('raw',key,'HKDF',false,['deriveBits'])
 return new Uint8Array(await crypto.subtle.deriveBits({name:'HKDF',hash:'SHA-256',salt,info},k,length*8))
}
export async function encryptPush(subscription,payload){
 if(!validSubscription(subscription))throw Error('Invalid subscription')
 const client=from64(subscription.keys.p256dh),auth=from64(subscription.keys.auth)
 const pair=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits'])
 const server=new Uint8Array(await crypto.subtle.exportKey('raw',pair.publicKey))
 const key=await crypto.subtle.importKey('raw',client,{name:'ECDH',namedCurve:'P-256'},false,[])
 const shared=await crypto.subtle.deriveBits({name:'ECDH',public:key},pair.privateKey,256)
 const ikm=await hkdf(shared,auth,join(enc.encode('WebPush: info\0'),client,server),32)
 const salt=crypto.getRandomValues(new Uint8Array(16))
 const cek=await hkdf(ikm,salt,enc.encode('Content-Encoding: aes128gcm\0'),16)
 const nonce=await hkdf(ikm,salt,enc.encode('Content-Encoding: nonce\0'),12)
 const plaintext=join(enc.encode(payload),Uint8Array.of(2))
 if(plaintext.length>3993)throw Error('Push payload too large')
 const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv:nonce},await crypto.subtle.importKey('raw',cek,'AES-GCM',false,['encrypt']),plaintext)
 const head=Buffer.alloc(21);head.set(salt);head.writeUInt32BE(4096,16);head[20]=server.length
 return join(head,server,new Uint8Array(cipher))
}
async function vapid(env,endpoint){
 const raw=from64(env.VAPID_PUBLIC_KEY)
 const jwk={kty:'EC',crv:'P-256',x:b64(raw.subarray(1,33)),y:b64(raw.subarray(33,65)),d:env.VAPID_PRIVATE_KEY,ext:true}
 const key=await crypto.subtle.importKey('jwk',jwk,{name:'ECDSA',namedCurve:'P-256'},false,['sign'])
 const jwt=b64(enc.encode(JSON.stringify({typ:'JWT',alg:'ES256'})))+'.'+b64(enc.encode(JSON.stringify({aud:new URL(endpoint).origin,exp:Math.floor(Date.now()/1000)+3600,sub:env.VAPID_CONTACT})))
 const signature=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,enc.encode(jwt))
 return 'vapid t='+jwt+'.'+b64(new Uint8Array(signature))+', k='+env.VAPID_PUBLIC_KEY
}
export async function deliverPush(env,sub,data,send=fetch){
 if(!configured(env)||!validSubscription(sub))return 400
 const body=await encryptPush(sub,JSON.stringify(data))
 const authorization=await vapid(env,sub.endpoint)
 const res=await send(sub.endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),headers:{authorization,'Content-Encoding':'aes128gcm','Content-Type':'application/octet-stream',TTL:'60',Urgency:'normal'},body})
 return res.status
}
export function initPush(sql){
 sql('CREATE TABLE IF NOT EXISTS push_subscriptions(room TEXT,uid INTEGER,endpoint TEXT,game INTEGER,body TEXT,PRIMARY KEY(room,uid,endpoint))')
 sql('CREATE TABLE IF NOT EXISTS push_outbox(room TEXT,uid INTEGER,endpoint TEXT,seq INTEGER,body TEXT,attempt INTEGER DEFAULT 0,due INTEGER,PRIMARY KEY(room,uid,endpoint,seq))')
}
export function pushRoute(req,env,sql,room,uid,body){
 const reply=(data,status=200)=>Response.json(data,{status,headers:{'cache-control':'no-store'}})
 if(req.method==='GET')return reply({key:configured(env)?env.VAPID_PUBLIC_KEY:''})
 if(req.method!=='POST')return reply({error:'Unsupported method'},405)
 if(!uid)return reply({error:'Sign in first'},401)
 if(!validSubscription(body?.subscription))return reply({error:'Invalid subscription'},400)
 const sub=body.subscription
 if(body.remove){
  sql('DELETE FROM push_subscriptions WHERE room=? AND uid=? AND endpoint=?',room,uid,sub.endpoint)
  sql('DELETE FROM push_outbox WHERE room=? AND uid=? AND endpoint=?',room,uid,sub.endpoint)
  return reply({ok:true})
 }
 if(!configured(env))return reply({error:'Device push is not configured'},503)
 if(!Number.isSafeInteger(body.game)||body.game<1)return reply({error:'Invalid game'},400)
 if(sql('SELECT count(*) n FROM push_subscriptions WHERE uid=?',uid)[0].n>=20&&!sql('SELECT endpoint FROM push_subscriptions WHERE room=? AND uid=? AND endpoint=?',room,uid,sub.endpoint).length)return reply({error:'Subscription limit'},429)
 sql('INSERT OR REPLACE INTO push_subscriptions VALUES(?,?,?,?,?)',room,uid,sub.endpoint,body.game,JSON.stringify({subscription:sub,wickets:body.wickets!==false,results:body.results!==false}))
 return reply({ok:true})
}
export function queuePush(sql,env,b){
 if(!configured(env)||(!b.wicket&&!b.finished))return
 for(const r of sql('SELECT * FROM push_subscriptions WHERE room=? AND game=?',b.matchId,b.game)){
  const p=JSON.parse(r.body)
  if((!b.wicket||!p.wickets)&&(!b.finished||!p.results))continue
  const title=b.finished?'Final result':'Wicket',text=b.battingTeam+' '+b.runs+'/'+b.wickets+' · '+b.commentary
  sql('INSERT OR IGNORE INTO push_outbox(room,uid,endpoint,seq,body,due) VALUES(?,?,?,?,?,?)',b.matchId,r.uid,r.endpoint,b.seq,JSON.stringify({match:b.matchId,game:b.game,seq:b.seq,title,text}),Date.now())
 }
}
export async function drainPush(sql,env){
 if(!configured(env))return
 const now=Date.now()
 sql('DELETE FROM push_subscriptions WHERE EXISTS(SELECT 1 FROM finals WHERE room=push_subscriptions.room AND game=push_subscriptions.game) AND NOT EXISTS(SELECT 1 FROM push_outbox WHERE room=push_subscriptions.room AND uid=push_subscriptions.uid AND endpoint=push_subscriptions.endpoint)')
 sql('DELETE FROM push_outbox WHERE attempt>=3 AND due<=?',now)
 const jobs=sql('SELECT * FROM push_outbox WHERE due<=? ORDER BY seq LIMIT 10',now)
 for(const j of jobs){
  const p=[j.room,j.uid,j.endpoint,j.seq]
  const remove=()=>sql('DELETE FROM push_outbox WHERE room=? AND uid=? AND endpoint=? AND seq=?',...p)
  const sub=sql('SELECT body FROM push_subscriptions WHERE room=? AND uid=? AND endpoint=?',j.room,j.uid,j.endpoint)[0]
  if(!sub){remove();continue}
  sql('UPDATE push_outbox SET attempt=attempt+1,due=? WHERE room=? AND uid=? AND endpoint=? AND seq=?',now+60000,...p)
  try{
   const status=await deliverPush(env,JSON.parse(sub.body).subscription,JSON.parse(j.body))
   if(status>=200&&status<300){remove();continue}
   if([404,410].includes(status)){sql('DELETE FROM push_subscriptions WHERE room=? AND uid=? AND endpoint=?',j.room,j.uid,j.endpoint);remove()}
   else if(status>=400&&status<500&&![408,429].includes(status))remove()
  }catch{}
 }
}
