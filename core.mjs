import {deliver} from './engine.js'
import {fixtures} from './fixtures.js'

export const rooms=Object.keys(fixtures), period=2900
export const schema='CREATE TABLE IF NOT EXISTS ticks(seq INTEGER PRIMARY KEY, at INTEGER NOT NULL, body TEXT NOT NULL)'
export const decode=r=>JSON.parse(r.body)
export function tick(sql,now=Date.now()){
  const [row]=sql('SELECT * FROM ticks ORDER BY seq DESC LIMIT 1')
  if(row && now-row.at<period)return null
  const prev=row?decode(row):{}
  const seq=(row?.seq??0)+1
  const balls={}
  for(const id of rooms){
    const p=prev[id],b=deliver(p)
    if(b.seq!==seq)throw Error('Broken sequence')
    if(b.innings===2)b.firstScore=p.firstScore||[p.runs,p.wickets]
    balls[id]={...b,matchId:id,at:now,battingTeam:fixtures[id][b.innings-1]}
  }
  // Only the winner of this conditional insert may publish.
  const bytes=JSON.stringify(balls)
  const accepted=sql('INSERT INTO ticks VALUES(?,?,?) ON CONFLICT(seq) DO NOTHING RETURNING seq',seq,now,bytes)
  return accepted.length?balls:null
}
export function replay(sql,id,since){
  if(!rooms.includes(id)||!Number.isSafeInteger(since)||since<0)throw Error('Invalid cursor')
  const head=sql('SELECT max(seq) AS n FROM ticks')[0].n||0
  if(since>head)return {reset:true,head,balls:[]}
  const balls=sql('SELECT body FROM ticks WHERE seq>? ORDER BY seq LIMIT 64',since).map(r=>decode(r)[id])
  return {head,balls,more:since+balls.length<head}
}
// Only a style choice crosses the model boundary. No generated stats.
export async function style(b,providers,ms=600){
  for(const ask of providers){
    const timeout=AbortSignal.timeout(ms)
    try{
      const label=await Promise.race([ask(b,timeout),new Promise((_,reject)=>timeout.addEventListener('abort',reject,{once:true}))])
      if(label==='a')return b.commentary
      if(label==='b')return b.batter+' faces '+b.bowler+' · '+b.commentary.split(' · ').slice(1).join(' · ')
    }catch{}
  }
  return b.commentary
}
export function requestInfo(url){
  const u=new URL(url,'http://localhost')
  const m=u.pathname.match(/^\/api\/matches\/([a-z]+)\/balls$/)
  const id=m?m[1]:u.searchParams.get('matchId')
  const raw=u.searchParams.get('since')??'0'
  if(!rooms.includes(id)||!/^\d+$/.test(raw)||!Number.isSafeInteger(+raw))return null
  return {id,since:+raw,ws:u.pathname==='/ws',http:!!m}
}
