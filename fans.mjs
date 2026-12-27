import { nextWindow } from './engine.js'
import { fixtures } from './fixtures.js'
export const buckets = ['0-5','6-10','11+']
const key = r => [r.game,r.innings,r.over]
const where = 'game=? AND innings=? AND over=?'
export function award(bucket,runs){
  const actual = runs <= 5 ? 0 : runs <= 10 ? 1 : 2
  return [10,3,0][Math.abs(buckets.indexOf(bucket)-actual)]
}

// Largest remainders guarantee a combined 100%, unless there are no votes.
export function distribution(counts){
  const total = counts.reduce((a,b)=>a+b,0)
  const percentages = counts.map(n=>total ? Math.floor(n*100/total) : 0)
  if(!total)return {total,percentages}
  const order = [0,1,2].sort((a,b)=>counts[b]*100%total-counts[a]*100%total)
  for(let i=0,n=100-percentages.reduce((a,b)=>a+b,0);i<n;i++) percentages[order[i]]++
  return {total,percentages}
}

export const achievements=[
  ['master','Prediction Master','500 points'],
  ['elite','Elite Predictor','1,000 points'],
  ['legend','Legend Predictor','2,500 points'],
  ['hall','Hall of Fame','5,000 points'],
  ['perfect','Perfect Predictor','5 consecutive submitted exact picks'],
  ['consistent','Consistency Champion','Enter 10 consecutive overs'],
  ['hot','Hot Streak','Score points on 5 consecutive submitted picks'],
  ['century','Century Predictor','Complete 100 picks'],
  ['comeback','Comeback King','2 zeroes, then 2 exact picks'],
  ['top','Top Performer','Top 10 with points in a match'],
  ['quick','Quick Predictor','10 on-time, scored entries'],
  ['specialist','Match Specialist','10 scored entries in one match']
]

export function advance(old,entry){
  const {points,game,ordinal,timed}=entry
  const s={
    game,ordinal,total:(old.total||0)+points,count:(old.count||0)+1,
    streak:old.ordinal===ordinal-1 ? old.streak+1 : 1,
    gameCount:old.game===game ? old.gameCount+1 : 1,
    exact:points===10 ? (old.exact||0)+1 : 0,
    hot:points>0 ? (old.hot||0)+1 : 0,
    quick:(old.quick||0)+Number(timed),
    last:((old.last||'')+(points===10?'E':points===3?'N':'Z')).slice(-4)
  }
  const flags=[500,1000,2500,5000].map(n=>s.total>=n)
  flags.push(s.exact>=5,s.streak>=10,s.hot>=5,s.count>=100,s.last==='ZZEE',false,s.quick>=10,s.gameCount>=10)
  return {s,earned:achievements.filter((_,i)=>flags[i]).map(a=>a[0])}
}

export function install(sql){
 sql('CREATE TABLE IF NOT EXISTS guesses(room TEXT,game INTEGER,innings INTEGER,over INTEGER,uid INTEGER,bucket TEXT,points INTEGER,actual INTEGER,closed INTEGER,PRIMARY KEY(room,game,innings,over,uid))')
 sql('CREATE TABLE IF NOT EXISTS honours(room TEXT,uid INTEGER,progress TEXT,badges TEXT,PRIMARY KEY(room,uid))')
 sql('CREATE TABLE IF NOT EXISTS polls(room TEXT,game INTEGER,uid INTEGER,team TEXT,PRIMARY KEY(room,game,uid))')
}
export function settle(sql,b){
 if(!b.overEnd&&!b.inningsEnd)return
 const args=[b.matchId,b.game,b.innings,b.over]
 if(b.inningsEnd)sql('UPDATE guesses SET points=-1,closed=? WHERE room=? AND game=? AND innings=? AND over>? AND points IS NULL',b.at,...args)
 const entries=sql('SELECT uid,bucket FROM guesses WHERE room=? AND game=? AND innings=? AND over=? AND points IS NULL',...args)
 for(const p of entries){
  const points=b.overEnd?award(p.bucket,b.overRuns):-1
  sql('UPDATE guesses SET points=?,actual=?,closed=? WHERE room=? AND game=? AND innings=? AND over=? AND uid=?',points,b.overEnd?b.overRuns:null,b.at,...args,p.uid)
  if(points<0)continue
  const [old]=sql('SELECT * FROM honours WHERE room=? AND uid=?',b.matchId,p.uid)
  const {s,earned}=advance(JSON.parse(old?.progress||'{}'),{points,game:b.game,ordinal:(b.game-1)*40+(b.innings-1)*20+b.over,timed:true})
  const badges=JSON.parse(old?.badges||'{}')
  for(const id of earned)badges[id]??=b.at
  sql('INSERT OR REPLACE INTO honours VALUES(?,?,?,?)',b.matchId,p.uid,JSON.stringify(s),JSON.stringify(badges))
 }
 if(entries.length)for(const row of board(sql,b,'match').slice(0,10)){
  if(!row.points)continue
  const [old]=sql('SELECT badges FROM honours WHERE room=? AND uid=?',b.matchId,row.uid)
  if(!old)continue
  const badges=JSON.parse(old.badges)
  if(!badges.top)sql('UPDATE honours SET badges=? WHERE room=? AND uid=?',JSON.stringify({...badges,top:b.at}),b.matchId,row.uid)
 }
}
function board(sql,b,period){
 const d=new Date(Date.now()+19800000)
 d.setUTCHours(0,0,0,0)
 if(period==='week')d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7)
 if(period==='month')d.setUTCDate(1)
 const season=10*Math.floor((b.game-1)/10)+1
 const [filter,...params]=period==='all'?['1']:period==='season'?['game BETWEEN ? AND ?',season,season+9]:['week','month'].includes(period)?['closed>=?',d.getTime()-19800000]:['game=?',b.game]
 return sql('SELECT uid,name,sum(points) points,count(*) completed,sum(points=10) exact FROM guesses JOIN fans ON fans.id=uid WHERE room=? AND points>=0 AND '+filter+' GROUP BY uid ORDER BY points DESC,exact DESC,uid',b.matchId,...params)
}
const result=(data,status=200)=>Response.json(data,{status,headers:{'cache-control':'no-store'}})
const fail=(error,s=400)=>result({error},s)
export function interact(sql,ctx,b,op,uid,body,u){
 const room=b.matchId,next=nextWindow(b)
 const keys=r=>[room,r.game,r.innings,r.over]
 const send=m=>{for(const s of ctx.getWebSockets(room))try{s.send(JSON.stringify(m))}catch{}}
 const round=r=>{
  const rows=sql('SELECT uid,bucket FROM guesses WHERE room=? AND game=? AND innings=? AND over=?',...keys(r))
  return {game:r.game,innings:r.innings,over:r.over,...distribution(buckets.map(k=>rows.filter(v=>v.bucket===k).length)),bucket:rows.find(v=>v.uid===uid)?.bucket}
 }
 if(body!==undefined&&!uid)return fail('Sign in to save your selection.',401)
 if(body!==undefined&&(!body||typeof body!=='object'))return fail('Invalid request')
 if(op==='vote'){
  if(body){
   if(body.game!==b.game||b.finished||!fixtures[room].includes(body.team))return fail('Voting closed',409)
   if(!sql('INSERT OR IGNORE INTO polls VALUES(?,?,?,?) RETURNING uid',room,b.game,uid,body.team).length)return fail('Already voted',409)
  }
  const rows=sql('SELECT * FROM polls WHERE room=? AND game=?',room,b.game)
  const [a,c]=fixtures[room],counts=Object.fromEntries([a,c].map(t=>[t,rows.filter(v=>v.team===t).length]))
  const poll={type:'poll',game:b.game,total:rows.length,...counts}
  if(body)send(poll)
  return result({...poll,mine:rows.find(v=>v.uid===uid)?.team})
 }
 if(op==='predictions'){
  if(!uid)return fail('Sign in first',401)
  if(!body)return result({picks:sql('SELECT game,innings,over,bucket,points FROM guesses WHERE room=? AND uid=? ORDER BY game DESC,innings DESC,over DESC LIMIT 100',room,uid)})
  if((body.game!==undefined&&body.game!==next.game)||body.innings!==next.innings||body.over!==next.over||!buckets.includes(body.bucket))return fail('Over changed. Refresh and choose again.',409)
  if(!sql('INSERT OR IGNORE INTO guesses(room,game,innings,over,uid,bucket) VALUES(?,?,?,?,?,?) RETURNING uid',...keys(next),uid,body.bucket).length)return fail('Already saved',409)
  send({type:'crowd',...next,...distribution(buckets.map(k=>sql('SELECT count(*) n FROM guesses WHERE room=? AND game=? AND innings=? AND over=? AND bucket=?',...keys(next),k)[0].n))})
  return result({saved:true})
 }
 if(op==='leaderboard')return result({leaderboard:board(sql,b,u.searchParams.get('period'))})
 const leaders=board(sql,b,'match'),pos=leaders.findIndex(v=>v.uid===uid)
 const [old]=uid?sql('SELECT * FROM honours WHERE room=? AND uid=?',room,uid):[]
 const offset=Math.max(0,parseInt(u.searchParams.get('offset'))||0)
 const records=uid?sql('SELECT game,innings,over,bucket,points,actual FROM guesses WHERE room=? AND uid=? AND points IS NOT NULL ORDER BY game DESC,innings DESC,over DESC LIMIT 6 OFFSET ?',room,uid,offset):[]
 return result({uid,game:b.game,seq:b.seq,now:Date.now(),next:{...round(next),estimatedStart:b.at+2900*(1+(b.overEnd||b.inningsEnd?0:6-b.legal%6))},current:b.overEnd||b.inningsEnd?null:round(b),total:JSON.parse(old?.progress||'{}').total||0,rank:pos<0?null:pos+1,matchPoints:leaders[pos]?.points||0,top:leaders.slice(0,10),achievements,unlocked:Object.entries(JSON.parse(old?.badges||'{}')).map(([badge,at])=>({badge,at})),latestResult:records[0],history:records.slice(0,5),offset,more:records.length>5})
}
