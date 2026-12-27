import {install,settle,interact} from './fans.mjs'
import {fanId,sessionUser,community,init,promote} from './community.mjs'
import {advance} from './clock.mjs'
import {schema,decode,rooms,period} from './core.mjs'
import {fixtures,names} from './fixtures.js'
import {groundedAsk,commentaryBatch,inningsReport,initAI,hasAI} from './cloud-ai.mjs'
import {configured,initPush,pushRoute,queuePush,drainPush} from './web-push.mjs'

const json=(x,status=200)=>Response.json(x,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}})
const digest=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),n=>n.toString(16).padStart(2,'0')).join('')
const equal=(a,b)=>{if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0}
const tokenPattern=/^[a-f0-9-]{36,72}$/i
const PAGE=1024
export default {async fetch(req,env){
 const u=new URL(req.url),p=u.pathname
 if(p==='/community')return Response.redirect(u.origin+'/',302)
 if(p==='/ws'||p.startsWith('/api/')){
  if(req.headers.has('Origin')&&req.headers.get('Origin')!==u.origin)return json({error:'Origin not allowed'},403)
  const headers=new Headers(req.headers)
  const authorization=req.headers.get('authorization')
  const bearer=authorization?.match(/^Bearer (.+)$/i)?.[1]||''
  const session=req.headers.get('cookie')?.match(/(?:^|; *)fan=([a-f0-9-]{36,72})(?:;|$)/i)?.[1]||''
  headers.set('x-fan',tokenPattern.test(bearer||session)?bearer||session:'')
  headers.delete('cookie');headers.delete('authorization')
  headers.delete('x-kb-admin');headers.set('x-community','yes');headers.set('x-source',req.headers.get('CF-Connecting-IP')||'local')
  if(p==='/api/admin/promote'){
   const bootstrap=headers.get('x-admin-key')||''
   if(req.method!=='POST'||!env.ADMIN_BOOTSTRAP||!equal(await digest(bootstrap),await digest(env.ADMIN_BOOTSTRAP)))return json({error:'Admin operator only'},403)
   headers.set('x-kb-admin','1')
  }else if(p.endsWith('/simulate')){
   const oldKey=req.headers.get('cookie')?.match(/(?:^|; *)kb=([a-f0-9]{64})(?:;|$)/)?.[1]||''
   const key=headers.get('x-admin-key')||''
   if(env.ADMIN_HASH&&env.CHECK&&oldKey&&key&&equal(await digest(oldKey),env.CHECK)&&equal(await digest(key),env.ADMIN_HASH))headers.set('x-kb-admin','1')
  }
  headers.delete('x-admin-key')
  let body
  if(req.method==='POST'){
   if(Number(req.headers.get('content-length')||0)>8192)return json({error:'Request too large'},413)
   const reader=req.body?.getReader()
   const parts=[];let size=0
   if(reader){
    try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>8192){await reader.cancel();return json({error:'Request too large'},413)}parts.push(value)}}finally{reader.releaseLock()}
   }
   body=new Uint8Array(size);let offset=0;for(const part of parts){body.set(part,offset);offset+=part.length}
   if(!body.length)body=new TextEncoder().encode('{}')
   try{JSON.parse(new TextDecoder().decode(body))}catch{return json({error:'Invalid JSON'},400)}
   headers.set('content-type','application/json');headers.delete('content-length')
  }else if(req.method!=='GET'&&req.method!=='HEAD')return json({error:'Unsupported method'},405)
  const request=new Request(req.url,{method:req.method,headers,...(body?{body}:{} )})
  return env.ROOMS.get(env.ROOMS.idFromName('viewer')).fetch(request)
 }
 const asset=await env.ASSETS.fetch(req)
 const h=new Headers(asset.headers)
 h.set('X-Content-Type-Options','nosniff');h.set('Referrer-Policy','no-referrer')
 h.set('X-Frame-Options','DENY')
 return new Response(asset.body,{status:asset.status,headers:h})
}}
export class Coordinator{
 constructor(ctx,env){
  this.ctx=ctx;this.env=env
  this.sql=(q,...p)=>ctx.storage.sql.exec(q,...p).toArray()
  this.sql(schema)
  this.sql('CREATE TABLE IF NOT EXISTS finals(room TEXT,game INTEGER,seq INTEGER,body TEXT,PRIMARY KEY(room,game))')
  this.sql('CREATE INDEX IF NOT EXISTS finals_seq ON finals(seq DESC)')
  this.sql('CREATE TABLE IF NOT EXISTS spans(room TEXT,game INTEGER,start INTEGER,end INTEGER,PRIMARY KEY(room,game))')
  this.sql('CREATE TABLE IF NOT EXISTS pending_summary(room TEXT,game INTEGER,innings INTEGER,due INTEGER,PRIMARY KEY(room,game,innings))')
  this.sql('CREATE TABLE IF NOT EXISTS schema_meta(key TEXT PRIMARY KEY,value TEXT)')
  init(this.sql);install(this.sql);initAI(this.sql);initPush(this.sql)
  // Schema upgrades preserve the existing coordinator and all still-retained records.
  if(!this.sql("SELECT value FROM schema_meta WHERE key='spans-v1'").length){
   this.ctx.storage.transactionSync(()=>{
    for(const row of this.sql('SELECT * FROM ticks ORDER BY seq'))for(const b of Object.values(decode(row)))this.recordSpan(b)
    this.sql("INSERT INTO schema_meta VALUES('spans-v1','1')")
   })
  }
 }
 recordSpan(b){
  // One start per match, one end per match; no repeated writes on routine deliveries.
  if(b.innings===1&&b.legal===Number(b.legalBall)&&b.runs===b.added&&b.wickets===Number(b.wicket)||!this.sql('SELECT start FROM spans WHERE room=? AND game=?',b.matchId,b.game).length){
   this.sql('INSERT OR IGNORE INTO spans(room,game,start) VALUES(?,?,?)',b.matchId,b.game,b.seq)
  }
  if(b.finished)this.sql('UPDATE spans SET end=? WHERE room=? AND game=?',b.seq,b.matchId,b.game)
 }
 head(){return this.sql('SELECT * FROM ticks ORDER BY seq DESC LIMIT 1')[0]}
 balls(id,since,limit=PAGE,end=Number.MAX_SAFE_INTEGER){
  return this.sql('SELECT json_extract(body,?) AS ball FROM ticks WHERE seq>? AND seq<=? ORDER BY seq LIMIT ?','$.'+id,since,end,limit).map(r=>JSON.parse(r.ball))
 }
 gameRows(id,game){
  const span=this.sql('SELECT start,end FROM spans WHERE room=? AND game=?',id,game)[0]
  if(!span)return []
  const max=span.end??this.head()?.seq??span.start
  const list=[];let cursor=span.start-1
  while(cursor<max){const part=this.balls(id,cursor,PAGE,max);if(!part.length)break;list.push(...part);cursor=part.at(-1).seq}
  return list.filter(b=>b.game===game)
 }
 aiFor(id,start,end){
  if(end<start)return []
  const lines=this.sql('SELECT body FROM ai_lines WHERE seq BETWEEN ? AND ? ORDER BY seq',start,end).flatMap(r=>JSON.parse(r.body))
  for(const r of this.sql('SELECT body FROM ai_batches WHERE first<=? AND last>=? ORDER BY first',end,start))lines.push(...JSON.parse(r.body))
  return [...new Map(lines.filter(x=>x.room===id&&x.seq>=start&&x.seq<=end).map(x=>[x.seq,x])).values()].sort((a,b)=>a.seq-b.seq)
 }
 send(id,message){
  const encoded=JSON.stringify(message)
  for(const s of this.ctx.getWebSockets(id))try{
   if(s.deserializeAttachment?.()?.replaying)continue
   s.send(encoded)
  }catch{}
 }
 // Hold each reconnecting socket behind an ordered replay barrier. Other sockets still receive live events.
 async replaySocket(server,id,since){
  let cursor=since
  try{
   for(;;){
    if(server.readyState!==1)return
    const head=this.head().seq
    if(cursor>=head){
     // No await here: ready and live eligibility are committed before the next event.
     server.send(JSON.stringify({type:'ready',seq:cursor}))
     server.serializeAttachment({replaying:false})
     for(const line of this.aiFor(id,Math.max(since+1,cursor-360),cursor))server.send(JSON.stringify({type:'commentary',seq:line.seq,line:line.line,ai:true}))
     return
    }
    const page=this.balls(id,cursor,128,head)
    if(!page.length||page[0].seq!==cursor+1){server.send(JSON.stringify({type:'reset',seq:head,first:this.sql('SELECT min(seq) n FROM ticks')[0].n}));server.close(1000,'History unavailable');return}
    for(const b of page){if(b.seq!==cursor+1)throw Error('History gap');server.send(JSON.stringify(b));cursor=b.seq}
    // Small chunks prevent monopolizing the coordinator during reconnect.
    await new Promise(resolve=>setTimeout(resolve,1))
   }
  }catch{try{server.close(1011,'Replay interrupted; reconnect with last sequence')}catch{}}
 }
 fullHistory(id,since,head,first,reset){
  let cursor=since,stage=0,prefix=false,commentaryCursor=Math.max(since,first-1),commentaryPrefix=false
  const encoder=new TextEncoder()
  const header=JSON.stringify({reset,first,head,more:false}).slice(0,-1)+',"balls":['
  const stream=new ReadableStream({pull:controller=>{
   try{
    if(stage===0){
     controller.enqueue(encoder.encode(header));stage=1;return
    }
    if(stage===1){
     const list=this.balls(id,cursor,PAGE,head)
     if(list.length){
      controller.enqueue(encoder.encode((prefix?',':'')+list.map(b=>JSON.stringify(b)).join(',')))
      prefix=true;cursor=list.at(-1).seq;return
     }
     controller.enqueue(encoder.encode('],"commentary":['));stage=2;return
    }
    if(stage===2&&commentaryCursor<head){
     const end=Math.min(head,commentaryCursor+PAGE)
     const lines=this.aiFor(id,Math.max(first,commentaryCursor+1),end)
     if(lines.length){
      controller.enqueue(encoder.encode((commentaryPrefix?',':'')+lines.map(b=>JSON.stringify(b)).join(',')))
      commentaryPrefix=true
     }else controller.enqueue(encoder.encode(' '))
     commentaryCursor=end;return
    }
    controller.enqueue(encoder.encode(']}'));controller.close()
   }catch(e){controller.error(e)}
  }})
  return new Response(stream,{headers:{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'}})
 }
 async schedule(force=false){
  const last=this.head()
  if(!last)return
  const keep=this.env.KEEP_LIVE==='true'||this.ctx.getWebSockets().length||configured(this.env)&&this.sql('SELECT 1 FROM push_subscriptions LIMIT 1').length
  if(!keep&&!force)return
  const old=await this.ctx.storage.getAlarm()
  const next=Math.max(Date.now()+20,last.at+period)
  if(old===null||old===undefined||Math.abs(old-next)>50)await this.ctx.storage.setAlarm(next)
 }
 async fetch(req){
  const u=new URL(req.url),p=u.pathname
  if(p==='/api/health'){this.sync();await this.schedule();this.background();return json({status:'ok'})}
  if(p==='/api/admin/promote'){
   if(req.method!=='POST'||req.headers.get('x-kb-admin')!=='1')return json({error:'Admin operator only'},403)
   return promote(req,this.ctx,this.sql)
  }
  if(p==='/api/auth/signup'||p==='/api/auth/login'){
   const now=Date.now(),key=req.headers.get('x-source')||'local'
   this.loginWindows??=new Map()
   for(const [ip,w] of this.loginWindows)if(w.until<=now)this.loginWindows.delete(ip)
   const w=this.loginWindows.get(key)||{count:0,until:now+60000}
   if(++w.count>12||this.loginWindows.size>4000)return json({error:'Please wait one minute before trying again.'},429)
   this.loginWindows.set(key,w)
   // Persist hashed login throttles so a coordinator restart cannot reset the window.
   const form=await req.clone().json().catch(()=>({}))
   const identifier=String(form?.identifier||form?.email||form?.handle||'').trim().toLowerCase().slice(0,254)
   const buckets=[[await digest('address:'+key),12],...(identifier?[[await digest('account:'+identifier),20]]:[])]
   const permitted=this.ctx.storage.transactionSync(()=>{
    this.sql('DELETE FROM auth_limits WHERE bucket IN (SELECT bucket FROM auth_limits WHERE until<=? LIMIT 100)',now)
    if(this.sql('SELECT count(*) n FROM auth_limits')[0].n>4000)return false
    for(const [bucket,limit] of buckets){
     const row=this.sql('SELECT count,until FROM auth_limits WHERE bucket=?',bucket)[0]
     if(row&&row.until>now&&row.count>=limit)return false
    }
    for(const [bucket] of buckets)this.sql('INSERT INTO auth_limits VALUES(?,?,1) ON CONFLICT(bucket) DO UPDATE SET count=CASE WHEN until<=? THEN 1 ELSE count+1 END,until=CASE WHEN until<=? THEN excluded.until ELSE until END',bucket,now+60000,now,now)
    return true
   })
   if(!permitted)return json({error:'Please wait one minute before trying again.'},429)
  }
  if(p.startsWith('/api/auth/'))return community(req,this.ctx,this.env,this.sql)
  if(p==='/api/admin/status'){
   const user=await sessionUser(req,this.sql)
   if(req.method!=='GET'||user?.role!=='admin')return json({error:'Admin only'},403)
   const head=this.head()?.seq||0,first=this.sql('SELECT min(seq) n FROM ticks')[0].n
   const cursor=this.sql('SELECT last FROM ai_progress WHERE id=1')[0]?.last??(first?first-1:0)
   // Count unique generated delivery records, not attempted ranges.
   const coverage=this.sql("SELECT coalesce(sum(n),0) records,coalesce(sum(n=3),0) groups,max(seq) latest FROM (SELECT seq,count(*) n FROM (SELECT DISTINCT json_extract(j.value,'$.seq') seq,json_extract(j.value,'$.room') room FROM (SELECT body FROM ai_lines UNION ALL SELECT body FROM ai_batches) a,json_each(a.body) j WHERE json_extract(j.value,'$.seq')>=?) GROUP BY seq)",first??1)[0]
   return json({head,first,aiThrough:cursor,aiEnriched:coverage.groups,aiRecordsEnriched:coverage.records,aiLatest:coverage.latest,aiPending:Math.max(0,head-cursor),usage:this.sql('SELECT * FROM ai_usage ORDER BY day DESC,purpose LIMIT 28'),providerUsage:this.sql('SELECT * FROM ai_provider_usage ORDER BY day DESC,provider LIMIT 21'),aiOutcomes:this.sql('SELECT * FROM ai_outcomes ORDER BY day DESC,purpose,provider,outcome LIMIT 64'),push:configured(this.env),bookmark:typeof this.ctx.storage.getCurrentBookmark==='function'?await this.ctx.storage.getCurrentBookmark().catch(()=>null):null})
  }
  const match=p.match(/^\/api\/matches\/(demo|cape|oval)\/(\w+)$/)
  const id=p==='/ws'?u.searchParams.get('matchId'):match?.[1]
  if(p!=='/api/matches'&&p!=='/api/records'&&p!=='/api/readiness'&&!rooms.includes(id))return json({error:'Route not found'},404)
  if(match?.[2]==='simulate'){
   const user=await sessionUser(req,this.sql)
   if(req.method!=='POST'||(user?.role!=='admin'&&req.headers.get('x-kb-admin')!=='1'))return json({error:'Admin only'},403)
   const prior=this.head()?.seq||0,remaining=this.sync(),row=this.head()
   await this.schedule();this.background()
   return json({ball:decode(row)[id],advanced:row.seq-prior,remaining})
  }
  if(match?.[2]==='chat')return community(req,this.ctx,this.env,this.sql,id)
  if(match?.[2]==='push'){
   const uid=await fanId(req,this.sql),body=req.method==='POST'?await req.json().catch(()=>null):null
   const res=pushRoute(req,this.env,this.sql,id,uid,body)
   if(req.method==='POST'&&res.ok){this.sync();await this.schedule();this.background()}
   return res
  }
  const fanOps=['arena','leaderboard','predictions','vote']
  if(fanOps.includes(match?.[2])){
   const post=req.method==='POST'
   if(req.method!=='GET'&&!(post&&['predictions','vote'].includes(match[2])))return json({},405)
   const body=post?await req.json().catch(()=>null):undefined
   const uid=await fanId(req,this.sql)
   if(post&&req.headers.has('X-Profile')&&String(uid)!==req.headers.get('X-Profile'))return json({error:'Refresh your profile'},409)
   if(this.sync()){await this.schedule(true);return json({catchingUp:true},503)}
   await this.schedule();this.background()
   return interact(this.sql,this.ctx,decode(this.head())[id],match[2],uid,body,u)
  }
  if(req.method!==(match?.[2]==='ask'?'POST':'GET'))return json({error:'Unsupported method'},405)
  if(p==='/ws'&&req.headers.get('upgrade')?.toLowerCase()!=='websocket')return json({error:'WebSocket upgrade required'},400)
  if(this.sync()){await this.schedule(true);return json({catchingUp:true},503)}
  await this.schedule(p==='/ws');this.background()
  const last=this.head(),head=last.seq,latest=decode(last)
  if(p==='/api/readiness')return json({status:'ok',seq:head,ai:hasAI(this.env),push:configured(this.env)})
  if(p==='/api/records')return json({results:this.sql('SELECT body FROM finals ORDER BY seq DESC,room LIMIT 300').map(r=>JSON.parse(r.body)),next:null})
  if(p==='/api/matches')return json({matches:rooms.map(k=>({id:k,teams:fixtures[k].map(t=>names[t]),game:latest[k].game,latest:latest[k],ai:hasAI(this.env)}))})
  const since=Number(u.searchParams.get('since')||0)
  if(!Number.isSafeInteger(since)||since<0)return json({error:'Invalid cursor',head},400)
  const first=this.sql('SELECT min(seq) n FROM ticks')[0].n
  const reset=since<first-1||since>head
  const active=()=>this.gameRows(id,latest[id].game)
  if(p==='/ws'){
   const [client,server]=Object.values(new WebSocketPair())
   this.ctx.acceptWebSocket(server,[id,'community-'+id])
   if(reset){
    server.send(JSON.stringify({type:'reset',seq:head,first}))
    server.close(1000,'Legacy cursor unavailable')
   }else{
    server.serializeAttachment({replaying:true})
    this.ctx.waitUntil(this.replaySocket(server,id,since))
   }
   return new Response(null,{status:101,webSocket:client})
  }
  switch(match[2]){
   case 'balls':{
    const hasCursor=u.searchParams.has('since'),limit=u.searchParams.has('limit')?Number(u.searchParams.get('limit')):null
    if(limit!==null&&(!Number.isSafeInteger(limit)||limit<1||limit>PAGE))return json({error:'Limit must be 1–1024'},400)
    if(hasCursor&&limit===null&&head-since>PAGE)return this.fullHistory(id,since,head,first,reset)
    const list=hasCursor?this.balls(id,since,limit??PAGE):active()
    const cursor=list.at(-1)?.seq??since
    return json({reset,first,head,more:cursor<head,balls:list,commentary:this.aiFor(id,list[0]?.seq??head+1,cursor)})
   }
   case 'ask':{
    const q=(await req.json().catch(()=>null))?.question
    if(typeof q!=='string'||!q.trim()||q.length>200)return json({error:'Enter a short question'},400)
    return json({answer:await groundedAsk(this.env,this.sql,q,active())})
   }
   case 'summary':{
    const game=Number(u.searchParams.get('game')),innings=Number(u.searchParams.get('innings'))
    if(!Number.isSafeInteger(game)||![1,2].includes(innings))return json({error:'Invalid innings'},400)
    const stored=this.sql('SELECT body FROM summaries WHERE room=? AND game=? AND innings=?',id,game,innings)[0]
    if(stored)return json({summary:JSON.parse(stored.body)})
    const scoped=this.gameRows(id,game).filter(b=>b.innings===innings)
    if(!scoped.length)return json({error:'No deliveries for this innings yet.'},404)
    const summary=await inningsReport(this.env,this.sql,scoped)
    if(scoped.at(-1).inningsEnd)this.sql('INSERT OR REPLACE INTO summaries VALUES(?,?,?,?)',id,game,innings,JSON.stringify(summary))
    return json({summary})
   }
   case 'history':{
    if(!u.searchParams.has('game'))return json({games:this.sql('SELECT body FROM finals WHERE room=? ORDER BY game DESC LIMIT 200',id).map(r=>JSON.parse(r.body))})
    const game=Number(u.searchParams.get('game'))
    if(!this.sql('SELECT seq FROM finals WHERE room=? AND game=?',id,game).length)return json({error:'No completed game'},404)
    return json({balls:this.gameRows(id,game)})
   }
   default:return json({error:'Route not found'},404)
  }
 }
 webSocketMessage(s){s.close(1008,'Read only')}
 webSocketClose(s){try{s.close(1000)}catch{}}
 sync(now=Date.now()){
  const {groups,remaining}=this.ctx.storage.transactionSync(()=>{
   const r=this.head(),start=r?r.at-(r.seq-1)*period:now
   const out=advance({start,seed:'i19-'+start,seq:r?.seq||0,latest:r&&decode(r)},now)
   for(const g of out.groups){
    this.sql('INSERT INTO ticks VALUES(?,?,?)',g.demo.seq,g.demo.at,JSON.stringify(g))
    for(const b of Object.values(g)){
     this.recordSpan(b);settle(this.sql,b)
     if(b.finished)this.sql('INSERT OR IGNORE INTO finals VALUES(?,?,?,?)',b.matchId,b.game,b.seq,JSON.stringify(b))
     if(b.inningsEnd)this.sql('INSERT OR IGNORE INTO pending_summary VALUES(?,?,?,?)',b.matchId,b.game,b.innings,now)
     // Historical catch-up should not send stale device alerts.
     if(now-b.at<period*2)queuePush(this.sql,this.env,b)
    }
   }
   return out
  })
  for(const g of groups)for(const id of rooms)this.send(id,g[id])
  return remaining
 }
 async alarm(){
  const keep=this.env.KEEP_LIVE==='true'||this.ctx.getWebSockets().length||configured(this.env)&&this.sql('SELECT 1 FROM push_subscriptions LIMIT 1').length
  if(!keep)return
  const lag=this.sync(),r=this.head()
  await this.ctx.storage.setAlarm(lag?Date.now()+50:Math.max(Date.now()+50,r.at+period))
  this.background()
 }
 background(){
  if(this.busy||!this.ctx.waitUntil)return
  this.busy=true
  this.ctx.waitUntil(this.work().catch(()=>{}).finally(()=>{this.busy=false}))
 }
 async work(){
  await drainPush(this.sql,this.env)
  if(!hasAI(this.env))return
  // Current commentary has priority over a large historical queue.
  const retry=Number(this.sql("SELECT value FROM schema_meta WHERE key='ai-retry'")[0]?.value||0)
  if(Date.now()>=retry){
   const first=this.sql('SELECT min(seq) n FROM ticks')[0].n,head=this.head()?.seq||0
   if(first){
    const previous=this.sql('SELECT last FROM ai_progress WHERE id=1')[0]?.last??(first-1)
    let cursor=Math.max(first-1,previous)
    // Advance only across known processed ranges, including already generated recent history.
    const advanceCursor=()=>{
     for(let i=0;i<128&&cursor<head;i++){
      const covered=this.sql('SELECT max(last) n FROM ai_batches WHERE first<=? AND last>=?',cursor+1,cursor+1)[0]?.n
      if(covered!=null){cursor=covered;continue}
      if(this.sql('SELECT 1 FROM ai_lines WHERE seq=?',cursor+1).length){cursor++;continue}
      break
     }
    }
    advanceCursor()
    if(cursor!==previous)this.sql('INSERT OR REPLACE INTO ai_progress VALUES(1,?)',cursor)
    const failures=Number(this.sql("SELECT value FROM schema_meta WHERE key='ai-fails'")[0]?.value||0)
    const size=failures>=2?1:Math.max(1,Math.min(6,Number(this.env.AI_BATCH_GROUPS)||3))
    const missing=(start,end)=>{
     const found=this.sql('SELECT t.* FROM ticks t WHERE t.seq BETWEEN ? AND ? AND NOT EXISTS(SELECT 1 FROM ai_batches a WHERE a.first<=t.seq AND a.last>=t.seq) AND NOT EXISTS(SELECT 1 FROM ai_lines a WHERE a.seq=t.seq) ORDER BY t.seq LIMIT ?',start,end,size)
     const rows=[]
     for(const r of found){if(rows.length&&r.seq!==rows.at(-1).seq+1)break;rows.push(r)}
     return rows
    }
    // Use latest complete batch; older missed records remain eligible for bounded backfill.
    const recent=missing(Math.max(cursor+1,head-size*2+1),head)
    const oldest=recent.length>=size?recent:missing(cursor+1,Math.min(head,cursor+255))
    const rs=recent.length>=size?recent:oldest
    const complete=rs.length>=size || rs.length>0&&rs.at(-1).seq<head-size
    if(complete){
     const balls=rs.flatMap(r=>Object.values(decode(r)))
     const lines=await commentaryBatch(this.env,this.sql,balls)
     if(!lines){
      this.sql("INSERT OR REPLACE INTO schema_meta VALUES('ai-retry',?)",String(Date.now()+30000))
      this.sql("INSERT OR REPLACE INTO schema_meta VALUES('ai-fails',?)",String(Math.min(5,failures+1)))
     }else{
      this.ctx.storage.transactionSync(()=>{
       this.sql('INSERT OR REPLACE INTO ai_batches VALUES(?,?,?)',rs[0].seq,rs.at(-1).seq,JSON.stringify(lines))
       if(rs[0].seq===cursor+1){cursor=rs.at(-1).seq;advanceCursor();this.sql('INSERT OR REPLACE INTO ai_progress VALUES(1,?)',cursor)}
       this.sql("DELETE FROM schema_meta WHERE key IN ('ai-fails','ai-retry')")
      })
      for(const line of lines)this.send(line.room,{type:'commentary',seq:line.seq,line:line.line,ai:true})
     }
    }
   }
  }
  const summaryDay=new Date().toISOString().slice(0,10)
  const summaryCap=Number(this.env.AI_SUMMARY_CALLS_PER_DAY??30)
  const summaryUsed=this.sql("SELECT calls FROM ai_usage WHERE day=? AND purpose='summary'",summaryDay)[0]?.calls??0
  if(!Number.isSafeInteger(summaryCap)||summaryCap<=summaryUsed)return
  const summaryNext=Number(this.sql("SELECT value FROM schema_meta WHERE key='summary-work-next'")[0]?.value||0)
  if(Date.now()<summaryNext)return
  const job=this.sql('SELECT * FROM pending_summary WHERE due<=? ORDER BY due LIMIT 1',Date.now())[0]
  if(job){
   this.sql("INSERT OR REPLACE INTO schema_meta VALUES('summary-work-next',?)",String(Date.now()+60000))
   const rows=this.gameRows(job.room,job.game).filter(b=>b.innings===job.innings)
   if(rows.length){
    const summary=await inningsReport(this.env,this.sql,rows)
    const previous=this.sql('SELECT body FROM summaries WHERE room=? AND game=? AND innings=?',job.room,job.game,job.innings)[0]
    if(!previous||summary.ranked)this.sql('INSERT OR REPLACE INTO summaries VALUES(?,?,?,?)',job.room,job.game,job.innings,JSON.stringify(summary))
    if(summary.ranked)this.sql('DELETE FROM pending_summary WHERE room=? AND game=? AND innings=?',job.room,job.game,job.innings)
    else this.sql('UPDATE pending_summary SET due=? WHERE room=? AND game=? AND innings=?',Date.now()+3600000,job.room,job.game,job.innings)
   }else this.sql('DELETE FROM pending_summary WHERE room=? AND game=? AND innings=?',job.room,job.game,job.innings)
  }
 }
}
