// All mutations run within the room's existing SQLite writer transaction.
import { nextWindow } from './engine.js'
import { unpack } from './archive.js'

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

export function createArena(db){
  db.exec(`
    CREATE TABLE IF NOT EXISTS rounds(
      ordinal INTEGER PRIMARY KEY,game INTEGER,innings INTEGER,over INTEGER,
      frozen TEXT NOT NULL,actual INTEGER,closed INTEGER,UNIQUE(game,innings,over));
    CREATE TABLE IF NOT EXISTS pickTimes(uid INTEGER,game INTEGER,innings INTEGER,over INTEGER,at INTEGER,
      PRIMARY KEY(uid,game,innings,over));
    CREATE TABLE IF NOT EXISTS progress(uid INTEGER PRIMARY KEY,state TEXT);
    CREATE TABLE IF NOT EXISTS earned(uid INTEGER,badge TEXT,at INTEGER,PRIMARY KEY(uid,badge));
    CREATE INDEX IF NOT EXISTS arena_over ON picks(game,innings,over,uid);
  `)
  const sql=q=>db.prepare(q)
  const counts=sql('SELECT bucket,count(*) n FROM picks WHERE '+where+' GROUP BY bucket')
  const snapshot=sql('SELECT * FROM rounds WHERE '+where)
  const lock=sql('INSERT OR IGNORE INTO rounds(game,innings,over,frozen) VALUES(?,?,?,?)')
  const unlock=sql('INSERT OR IGNORE INTO earned VALUES(?,?,?)')
  const player=sql('SELECT state FROM progress WHERE uid=?')
  const save=sql('INSERT OR REPLACE INTO progress VALUES(?,?)')
  const state=uid=>JSON.parse(player.get(uid)?.state||'{}')
  const submitted=sql('INSERT INTO pickTimes VALUES(?,?,?,?,?)')
  const pickRows=sql('SELECT uid,bucket FROM picks WHERE '+where)
  const timed=sql('SELECT at FROM pickTimes WHERE uid=? AND '+where)
  const setPoints=sql('UPDATE picks SET points=? WHERE uid=? AND '+where)
  const close=sql('UPDATE rounds SET actual=?,closed=? WHERE '+where+' AND closed IS NULL')
  const verified=sql('INSERT OR IGNORE INTO settled VALUES(?,?,?,?)')
  const cancel=sql('UPDATE picks SET points=-1 WHERE game=? AND innings=? AND over>? AND points IS NULL')
  const leaders=sql(`SELECT uid,SUM(points) AS points,SUM(points=10) AS exact FROM picks
    WHERE game=? AND points>=0 GROUP BY uid ORDER BY points DESC,exact DESC,uid LIMIT 10`)
  function crowd(r){
    const rows=counts.all(...key(r))
    return distribution(buckets.map(k=>rows.find(x=>x.bucket===k)?.n||0))
  }
  function delivery(b,first){
    const k=key(b)
    if(first) lock.run(...k,JSON.stringify(crowd(b)))
    if(!b.overEnd && !b.inningsEnd)return
    if(b.inningsEnd) cancel.run(b.game,b.innings,b.over)
    const rounded=close.run(b.overEnd?b.overRuns:null,b.at,...k)
    if(!rounded.changes)return
    const {ordinal}=snapshot.get(...k)
    if(b.overEnd)verified.run(...k,b.at)
    const entries=pickRows.all(...k)
    for(const {uid,bucket} of entries){
      const points=b.overEnd ? award(bucket,b.overRuns) : -1
      setPoints.run(points,uid,...k)
      if(points<0)continue
      const submittedAt=timed.get(uid,...k)?.at
      const result=advance(state(uid),{ordinal,game:b.game,points,timed:submittedAt!=null && submittedAt<=b.at})
      save.run(uid,JSON.stringify(result.s))
      for(const badge of result.earned)unlock.run(uid,badge,b.at)
    }
    if(entries.length && b.overEnd)for(const p of leaders.all(b.game))if(p.points>0)unlock.run(p.uid,'top',b.at)
  }
  // Rebuild old games with picks once, including compressed deliveries.
  function migrate(){
    if(sql('SELECT 1 FROM rounds LIMIT 1').get())return
    const start=sql('SELECT coalesce((SELECT min(game) FROM picks),max(game)) AS n FROM balls').get().n
    if(start==null)return
    let previous
    for(const row of sql('SELECT body FROM balls WHERE game>=? ORDER BY seq').iterate(start)){
      const b=JSON.parse(unpack(row.body))
      const id=key(b).join('/')
      delivery(b,previous!==id)
      previous=id
    }
  }
  function view(b,uid,board,limit,offset=0){
    const next=nextWindow(b)
    const current=snapshot.get(...key(b))
    const mine=r=>uid?sql('SELECT bucket FROM picks WHERE uid=? AND '+where).get(uid,...key(r))?.bucket:null
    const records=sql(`SELECT p.game,p.innings,p.over,p.bucket,p.points,r.actual,r.closed,r.frozen
      FROM picks p LEFT JOIN rounds r USING(game,innings,over)
      WHERE p.uid=? AND p.points IS NOT NULL ORDER BY p.game DESC,p.innings DESC,p.over DESC LIMIT ? OFFSET ?`)
    const history=uid?records.all(uid,limit+1,offset):[]
    const latestResult=uid && offset ? records.get(uid,1,0) : history[0]
    const active=!b.inningsEnd && !b.overEnd && current
    const pos=board.findIndex(x=>x.uid===uid)
    const locked=mine(next)
    const legalLeft=b.inningsEnd||b.overEnd?0:6-b.legal%6
    return {
      uid,seq:b.seq,now:Date.now(),game:b.game,
      next:{...next,...crowd(next),bucket:locked,estimatedStart:b.at+2500*(legalLeft+1)},
      current:active?{game:b.game,innings:b.innings,over:b.over,...JSON.parse(current.frozen),bucket:mine(b)}:null,
      total:uid?state(uid).total||0:0,rank:pos<0?null:pos+1,matchPoints:board[pos]?.points||0,
      top:board.slice(0,10),achievements,
      unlocked:uid?sql('SELECT badge,at FROM earned WHERE uid=?').all(uid):[],
      history:history.slice(0,limit).map(({frozen,...entry})=>({...entry,crowd:frozen?JSON.parse(frozen):null})),
      latestResult,offset,more:history.length>limit
    }
  }
  return {delivery,migrate,view,crowd,record:(uid,r)=>submitted.run(uid,...key(r),Date.now())}
}
