import {deliver} from './engine.js'
import {fixtures} from './fixtures.js'
export const period=2900
// Reproducible simulation only. Each room and sequence gets its own stream.
function stream(text){
 let x=2166136261
 for(const c of text)x=Math.imul(x^c.charCodeAt(0),16777619)
 return ()=>{x=(Math.imul(1664525,x)+1013904223)>>>0;return x/4294967296}
}
export function advance(state,now){
 const {start,seed,seq,latest}=state
 if(![start,now,seq].every(Number.isSafeInteger)||seq<0||!seed)throw Error('Invalid clock')
 const target=Math.max(seq,Math.floor((now-start)/period)+1)
 const groups=[]
 let prev=latest
 for(let n=seq+1;n<=Math.min(seq+16,target);n++){
  const group={}
  for(const id of Object.keys(fixtures)){
   const last=prev?.[id]
   if((last?.seq??0)!==n-1)throw Error('Incomplete checkpoint')
   const b=deliver(last,undefined,stream(seed+'/'+id+'/'+n))
   if(b.innings===2)b.firstScore=last.firstScore||[last.runs,last.wickets]
   group[id]={...b,matchId:id,at:start+(n-1)*period,battingTeam:fixtures[id][b.innings-1]}
  }
  groups.push(group);prev=group
 }
 const next=seq+groups.length
 return {state:{start,seed,seq:next,latest:prev},groups,remaining:target-next}
}
