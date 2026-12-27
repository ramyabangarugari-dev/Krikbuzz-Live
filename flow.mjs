import {Coordinator} from './worker.mjs'
import {deliver} from './engine.js'
import {DatabaseSync} from 'node:sqlite'
import assert from 'node:assert/strict'
for(const result of ['Wd','Nb']){
 const b=deliver(null,result)
 assert.deepEqual([b.runs,b.overs],[1,'0.0'])
}
let b
for(let i=0;i<66;i++)b=deliver(b,0)
assert.deepEqual([b.label,b.overs],['10.6','11.0'])
console.log('PASS first-ball extras and over rollover')
const db=new DatabaseSync(':memory:')
let now=100000,alarm=null
const clock=Date.now
Date.now=()=>now
let watching=false
const ctx={getWebSockets:()=>watching?[{send(){}}]:[],storage:{getAlarm:()=>alarm,setAlarm:v=>alarm=v,sql:{exec:(q,...params)=>({toArray:()=>db.prepare(q).all(...params)})},transactionSync(fn){db.exec('BEGIN');try{const out=fn();db.exec('COMMIT');return out}catch(e){db.exec('ROLLBACK');throw e}}}}
let w=new Coordinator(ctx,{UNTIL:1e12})
const get=async path=>(await w.fetch(new Request('https://lab/api/'+path))).json()
let token=''
const api=(route,body)=>w.fetch(new Request('https://lab/api/'+route,{method:body?'POST':'GET',headers:{'x-fan':token},body:body?JSON.stringify(body):undefined}))
const data={name:'A Fan',handle:'afan',password:'Game!987'}
const base='matches/demo/'
try{
 db.exec("CREATE TABLE chat(id INTEGER PRIMARY KEY,room TEXT,uid INTEGER,name TEXT,text TEXT,at INTEGER); INSERT INTO chat VALUES(1,'demo',1,'Old','Old test message',1)")
 assert.deepEqual((await get(base+'chat')).messages,[])
 assert.equal((await api(base+'predictions',{})).status,401)
 console.log('PASS private chat excluded and guest writes rejected')
 for(const password of ['NoDigit!','nopass1!','NOPASS1!','NoSymbol1','A1!a'])assert.equal((await api('auth/signup',{...data,password})).status,400)
 assert.equal((await api('auth/signup',{...data,handle:'bad name'})).status,400)
 const res=await api('auth/signup',data)
 assert.equal(res.status,200)
 token=res.headers.get('set-cookie').split(';')[0].slice(4)
 assert.equal((await api('auth/signup',data)).status,409)
 const n=(await (await api(base+'arena')).json()).next
 const pick={game:n.game,innings:n.innings,over:n.over,bucket:'0-5'}
 assert.equal((await api(base+'predictions',pick)).status,200)
 assert.equal((await api(base+'predictions',pick)).status,409)
 assert.equal((await api(base+'vote',{game:1,team:'IND'})).status,200)
 now+=2900*15
 await get('matches')
 assert.equal((await api(base+'predictions',pick)).status,409)
 const view=await (await api(base+'arena')).json()
 assert.equal(view.history.length,1)
 const top=await get(base+'leaderboard')
 assert.equal(top.leaderboard.length,1)
 assert.equal(top.leaderboard[0].points,view.history[0].points)
 assert.equal(view.rank,1)
 assert.equal((await get('matches/cape/leaderboard')).leaderboard.length,0)
 assert.equal((await get('matches/oval/leaderboard')).leaderboard.length,0)
 console.log('PASS save, duplicate and stale rejection, completed over, points, rank, room isolation')
 const chat=text=>w.fetch(new Request('https://lab/api/'+base+'chat',{method:'POST',headers:{'x-fan':token,'x-profile':'1'},body:JSON.stringify({text})}))
 assert.equal((await chat('Good fielding')).status,503)
 assert.deepEqual((await get(base+'chat')).messages,[])
 w.env.AI={run:async()=>({response:'ALLOW'})}
 assert.equal((await chat('Good fielding')).status,200)
 assert.equal((await get(base+'chat')).messages.length,1)
 assert.equal((await get('matches/cape/chat')).messages.length,0)
 console.log('PASS moderation outage, restoration and chat isolation')
 await api('auth/logout',{})
 assert.equal((await api(base+'predictions')).status,401)
 assert.equal((await api('auth/login',{...data,password:'Incorrect!123'})).status,401)
 assert.equal((await api('auth/login',data)).status,200)
 console.log('PASS logout, wrong password rejection and sign in')
}finally{Date.now=clock;db.close()}
