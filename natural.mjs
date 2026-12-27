import {answer} from './ai.js'
import {teams} from './engine.js'
import {names} from './fixtures.js'
const total=(xs,key)=>xs.reduce((a,b)=>a+Number(b[key]),0)
const count=(xs,fn)=>xs.filter(fn).length
const units=(n,s)=>n+' '+s+(n===1?'':'s')
function clean(text){
 return text.normalize('NFKC').toLowerCase().replace(/[’]/g,"'").replace(/\b(what|who|how|where)'s\b/g,'$1 is')
 .replace(/\b(wkts?|wckts?)\b/g,'wickets').replace(/\b(6s|sixers)\b/g,'sixes').replace(/\b4s\b/g,'fours').replace(/\bno-balls?\b/g,'no balls')
 .replace(/[?!.:,;]/g,' ').replace(/\s+/g,' ').trim()
 .replace(/^(?:(?:hi|hey|hello|ok|pls|plz|please|kindly|can you|could you|would you|tell me|show me|give me|i want to know|i wanna know|do you know|let me know|could i get|can i get) +)+/,'')
 .replace(/(?: (?:please|pls|plz|thanks|thank you|so far|right now|now|currently|at the moment|in this innings|in the current innings))+$/,'')
 .replace(/\bthe (last|previous|current|this|first|second)\b/g,'$1').replace(/\bprevious over\b/g,'last over')
}
export async function askMatch(text,history){
 let q=clean(text).replace(/\bsmashed\b/g,'hit').replace(/^what the score is$/,'current score').replace(/^who is leading the run chart$/,'top scorer').replace(/^how many more (balls|wickets|overs)/,'how many $1').replace(/\b(?:till now|till date|up to now|at present|as of now)$/,'').trim()
 const latest=history.at(-1)
 if(!latest)return 'Waiting for the first recorded delivery.'
 if(/\b(tomorrow|will win|forecast|future|predict|odds|going to win|will score)\b/.test(q))return 'I can’t verify a future result from the recorded match.'
 if(!q)return 'Ask about the score, a player or an over.'
 let rows=history.filter(b=>b.game===latest.game)
 const qualifiers=[...q.matchAll(/\b(first innings|second innings|1st innings|2nd innings|innings [12]|last innings|previous innings)\b/g)]
 if(qualifiers.length>1)return 'Please choose one innings.'
 let inn=latest.innings
 if(qualifiers.length){
  const f=qualifiers[0][0]
  inn=/previous|last/.test(f)?inn-1:/first|1/.test(f)?1:2
  q=q.replace(/(?:in |during |from |of |for )?(?:the )?(?:first innings|second innings|1st innings|2nd innings|innings [12]|last innings|previous innings)/,'').trim()
 }
 const selected=Object.entries(names).filter(([code,n])=>new RegExp('\\b('+code+'|'+n+')\\b','i').test(q))
 if(selected.length>1)return 'Please choose one batting team.'
 if(selected.length){
  const [code,n]=selected[0],t=rows.find(x=>x.battingTeam===code)
  if(!t||qualifiers.length&&t.innings!==inn)return 'No matching batting innings is recorded for '+code+'.'
  inn=t.innings
  q=q.replace(new RegExp('(?:\\b(?:for|by|of) )?\\b('+code+'|'+n+")\\b(?:'s)?",'i'),'').replace(/\s+/g,' ').trim()
 }
 const all=rows.filter(b=>b.innings===inn),end=all.at(-1)
 if(!end)return 'That innings has no recorded deliveries yet.'
 if(all.some((b,i)=>b.runs!==(all[i-1]?.runs||0)+b.added||b.wickets!==(all[i-1]?.wickets||0)+Number(b.wicket)||b.legal!==(all[i-1]?.legal||0)+Number(b.legalBall)||(i&&b.seq!==all[i-1].seq+1)))return 'The innings record is incomplete. Check the scorecard.'
 const ref=(b=end)=>'Game '+b.game+' · '+b.battingTeam+' · '+b.overs+' overs · #'+b.seq+' · '
 const source=ref()
 q=q.replace(/^(?:what is |what are |what was |what were |how many |how much |what )?(?:the )?/,'').trim()
 // Short questions often omit the verb. Keep the whole question anchored.
 const short=q.replace(/\b(?:batman|batsmen|batsman|batmen|batswoman|batter|batters)\b/g,'batter')
  .replace(/\b(?:currently|present|presently)\b/g,'current')
  .replace(/\b(?:wkt|wkts|wickets)\b/g,'wicket')
  .replace(/^(?:who (?:is|are|was|were) |name of |names of |name )?(?:the )?/,'')
  .replace(/ (?:names?|please|pls|at present|at the crease|on the pitch)$/,'').trim()
 if(/^(?:(?:current|both|two|current two|new) )?(?:batter|batting pair|batting|striker|non[ -]?striker|on strike|on the crease|at the crease|facing the ball|facing|playing at the crease|batting on strike)$/.test(short)){
  if(end.inningsEnd)return source+'This innings has ended. No batter is on strike.'
  const pair=teams[inn-1],on=pair[end.striker],off=pair[end.partner]
  if(!on||!off)return source+'The batting pair is not recorded.'
  if(short==='new batter'){
   const lastOut=all.filter(x=>x.wicket).at(-1)
   if(!lastOut)return source+'The opening pair is still batting.'
   return source+pair[end.wickets+1]+' came in after '+lastOut.batter+'. '+on+' on strike, '+off+' at the other end.'
  }
  return source+on+' on strike, '+off+' at the other end.'
 }
 if(/^(?:(?:current|latest|last|recent|previous) (?:wicket|dismissal)(?: (?:done|taken|got|made|claimed|picked up) by(?: whom| who)?| by(?: whom| who)?| taker| bowler| details| fall)?|(?:who|which bowler) (?:has |just |has just )?(?:took|taken|got|claimed|picked up|tooks|gets) (?:the )?(?:(?:last|latest|current|recent|previous) )?wicket|wicket (?:taken |done )?by(?: whom| who)?|(?:who )?(?:got out|was dismissed|out)(?: last| just now)?)$/.test(short)){
  const x=all.filter(b=>b.wicket).at(-1)
  if(!x)return source+'No wickets have fallen in this innings.'
  if(x.dismissal==='Run out')return ref(x)+x.batter+' was run out'+(x.fielder?' by '+x.fielder:'')+'. No wicket credited to the bowler.'
  return ref(x)+x.bowler+' took the wicket of '+x.batter+'. '+(x.dismissal==='Caught'&&x.fielder?'Caught by '+x.fielder:x.dismissal)+'.'
 }
 if(/^(?:current |last )?(?:bowler|bowling|bowling this over)$/.test(short))return source+end.bowler+' bowled the latest delivery.'
 if(/^(?:a match summary|match summary|summary|match situation|match status|match so far|is happening|happened in this match|how is (?:this |the )?match going|give me a summary|summari[sz]e (?:the |this )?match)$/.test(q)){
   const situation=end.finished?'Game complete.':end.target?(end.target-end.runs)+' to win from '+(120-end.legal)+' balls.':'First innings.'
   return source+end.runs+'/'+end.wickets+'. '+situation+' Latest delivery · '+end.commentary
 }
 if(/^(?:who (?:hit|scored) (?:the )?last |last )(six|four|boundary)$/.test(q)){
  const x=all.filter(b=>q.endsWith('six')?b.batRuns===6:q.endsWith('four')?b.batRuns===4:[4,6].includes(b.batRuns)).at(-1)
  return x?ref(x)+x.commentary:source+'No such boundary yet.'
 }
 if(/^(?:who (?:has )?bowled (?:the )?|which bowler bowled (?:the )?)?fastest (?:ball|delivery)(?: of (?:the )?innings)?$/.test(q)){
  const x=all.reduce((best,x)=>x.speed>best.speed?x:best)
  return ref(x)+x.bowler+' · '+x.speed+' km/h.'
 }
 if(/^(?:how fast was |speed of )?(?:the )?last (?:ball|delivery)(?: speed)?$/.test(q)&&/speed|fast/.test(q))return source+end.bowler+' · '+end.speed+' km/h.'
 if(/^(?:who (?:has |has taken |took |got )?|which bowler (?:took |has taken ))(?:the )?most wickets$/.test(q))return answer('who took the most wickets',all)
 const player=teams.flat().find(n=>new RegExp('\\b'+n+'\\b','i').test(q))
 if(player&&!selected.length&&!qualifiers.length&&!all.some(b=>b.batter===player)&&rows.some(b=>b.batter===player)&&!/(?:bowl|wicket)/.test(q)){
  return askMatch(clean(text)+' in first innings',history)
 }
 if(/^(?:(?:live|current|latest|match|team|total|batting|present|today's) )?(?:score|scoreboard|score update|scorecard|match update|update|runs|runs scored|total|total runs|score of this match|runs on the board|runs have they scored|runs have we scored|runs did score|runs has scored|runs are on the board|how are we doing|how is the match going)$/.test(q))
  return source+end.runs+'/'+end.wickets+' after '+end.overs+' overs.'
 if(/^(?:who (?:is |are )?(?:currently )?(?:batting|playing|at the crease|on strike|facing|batting at the moment)|(?:current )?(?:batsmen|batters|striker|non[- ]striker|batting pair)|who are the two batsmen|who is batting with whom)$/.test(q)){
  if(end.inningsEnd)return source+'This innings has ended.'
  const pair=teams[inn-1]
  return source+pair[end.striker]+' on strike, '+pair[end.partner]+' at the other end.'
 }
 if(/^(?:who (?:is |was )?(?:currently )?(?:bowling|bowling this over|the (?:current )?bowler)|(?:current )?bowler|bowler name|who bowled (?:the )?last (?:ball|over))$/.test(q)){
  const x=q.endsWith('last over')?all.filter(b=>b.overEnd).at(-1):end
  return x?ref(x)+x.bowler+' bowled '+(q.endsWith('last over')?'over '+x.over:'the latest delivery')+'.':'No completed over yet.'
 }
 if(/^(?:last (?:wicket|dismissal)|who (?:was |got |is )?(?:out|dismissed)(?: last)?|who (?:lost|took) (?:the )?last wicket)$/.test(q)){
  const x=all.filter(b=>b.wicket).at(-1)
  return x?ref(x)+x.commentary:source+'No wickets have fallen.'
 }
 if(/^(?:who (?:is |has |has scored |scored |made |got |has made )?(?:the )?|which (?:batter|player|batsman) (?:has |has scored |scored |made )?(?:the )?)?(?:highest (?:individual )?score|most runs|top (?:run )?scorer|leading run getter|leading scorer|highest run scorer|highest scoring (?:batsman|batter)|leading in runs|scored the highest runs|highest runs|scored more runs|is leading the run chart)$/.test(q))
  return answer('top scorer',all)
 if(/^(?:who|which (?:batter|player|batsman)) (?:has |has hit |hit |scored |has scored |made )?(?:the )?most (sixes|fours|boundaries)$/.test(q)){
  const stat=q.split(' ').at(-1)
  const map=new Map()
  for(const x of all)if(stat==='boundaries'?[4,6].includes(x.batRuns):x.batRuns===(stat==='sixes'?6:4))map.set(x.batter,(map.get(x.batter)||0)+1)
  const best=Math.max(0,...map.values())
  return source+(best?[...map].filter(([,n])=>n===best).map(([b])=>b).join(' and ')+' · '+stat+': '+best:'No '+stat+' yet')+'.'
 }
 if(/^(?:(?:current|present|live) )?(?:crr|run rate|scoring rate|runs per over|at what rate are they scoring)$/.test(q))return source+'Run rate '+end.runRate+'.'
 if(/^(?:rrr|required (?:run )?rate|run rate (?:do we need|required|needed)|runs (?:needed|required) per over)$/.test(q)){
  if(!end.target||end.inningsEnd)return source+'No active chase.'
  return source+'Required run rate '+((end.target-end.runs)*6/(120-end.legal)).toFixed(2)+'.'
 }
 if(/^(?:target(?: to win)?|chase target|are (?:we|they) chasing|is the target|(?:runs )?(?:are )?(?:they |we )?chasing)$/.test(q))return source+(end.target?'Target '+end.target+'.':end.inningsEnd?'Target '+(end.runs+1)+'.':'The first innings is still in progress.')
 if(/^(?:more )?(?:runs )?(?:more )?(?:are |is |do |does |did )?(?:they |we |the team |i )?(?:still )?(?:need|needs|needed|required|left to score)(?: (?:to win|to win the match|for victory|from how many balls|and balls left|to chase))?$/.test(q))return answer('runs needed',rows.filter(x=>x.innings<=inn))
 if(/^(?:balls|deliveries|overs|wickets) (?:are |do |does |have )?(?:we |they |team )?(?:have )?(?:still )?(?:left|remaining|in hand|remain|to go|left in hand)(?: in the innings| in this match| to play)?$/.test(q)){
  const n=end.inningsEnd?0:120-end.legal
  if(q.startsWith('wickets'))return source+units(10-end.wickets,'wicket')+' remaining.'
  return source+units(n,'ball')+' left ('+Math.floor(n/6)+' overs and '+units(n%6,'ball')+').'
 }
 if(/^(?:current )?(?:partnership|partnership runs|runs (?:in|for) (?:the )?(?:current )?partnership|runs have (?:they|the pair) added together)$/.test(q))return answer('current partnership',all)
 if(/^(?:happened (?:on|in|off) |result of )?(?:the )?last (?:ball|delivery|shot)$/.test(q))return source+end.commentary
 if(player){
  const keyed=q.replace(new RegExp('\\b'+player+"\\b(?:'s)?",'i'),'player')
  if(/^(?:(?:wickets (?:did |has )?player (?:take|taken|get)|player wickets)|(?:bowling figures|economy|economy rate) (?:of |for )?player|player (?:bowling figures|economy|economy rate))$/.test(keyed)){
   const spell=all.filter(b=>b.bowler===player)
   if(!spell.length)return source+player+' has not bowled in this innings.'
   const conceded=total(spell,'added'),legal=count(spell,b=>b.legalBall)
   return source+player+' · '+units(count(spell,b=>b.wicket&&b.dismissal!=='Run out'),'wicket')+' for '+conceded+' runs. Economy '+(legal?(conceded*6/legal).toFixed(2):'unavailable')+'.'
  }
  if(/^(?:(?:runs |balls )?(?:has |did |does )?player(?: (?:score|scored|made|make|hit|get|faced|face|strike rate|runs|stats|batting figures|batting score))?|(?:score|runs|strike rate|balls faced|stats|batting stats) (?:of |for )?player)$/.test(keyed)){
   const xs=all.filter(b=>b.batter===player)
   if(!xs.length)return source+player+' has not faced a recorded delivery.'
   const r=total(xs,'batRuns'),n=count(xs,b=>b.result!=='Wd')
   return source+player+' scored '+units(r,'run')+' from '+units(n,'ball')+'. Strike rate '+(n?(100*r/n).toFixed(2):'unavailable')+'.'
  }
 }
 let segment=all,scope=''
 const range=q.match(/(?:^| )(?:(?:in|off|from|during|across|out of) )?(?:the )?((?:last|past) (?:(one|two|three|four|five|[1-9]\d?) )?(?:completed )?overs?|this over|current over|powerplay|over (\d+)|(\d+)(?:st|nd|rd|th)? over)$/)
 if(range){
  let lo,hi
  if(range[1]==='powerplay'){lo=1;hi=6;scope='Powerplay so far'}
  else if(range[3]||range[4])lo=hi=Number(range[3]||range[4])
  else if(/this|current/.test(range[1]))lo=hi=end.over
  else{
   const n=({one:1,two:2,three:3,four:4,five:5})[range[2]]||Number(range[2]||1)
   hi=end.over-Number(!end.overEnd);lo=hi-n+1
  }
  if(lo<1||lo>end.over)return source+'That over range is not available yet.'
  segment=all.filter(x=>x.over>=lo&&x.over<=hi)
  scope=(scope||(hi===lo?'Over '+lo:'Overs '+lo+'–'+hi))+' · '
  q=q.slice(0,range.index).trim()
 }
 const metric=q.replace(/^(?:number of |total )/,'').replace(/ (?:were |have been |are |did they |did we |have they |have we |they )?(?:scored|hit|made|lost|fallen|fell|taken|down|score|go down|come|came|conceded)$/,'').replace(/^runs (?:came|did we get)$/,'runs')
 const prefix=ref(segment.at(-1))+scope
 if(metric==='runs'||(range&&['','score','happened'].includes(metric)))return prefix+units(total(segment,'added'),'run')+', '+units(count(segment,x=>x.wicket),'wicket')+'.'
 if(metric==='boundaries'||metric==='fours and sixes'||metric==='sixes and fours'){
  const f=count(segment,b=>b.batRuns===4),s=count(segment,b=>b.batRuns===6)
  return prefix+(f+s)+' boundaries ('+units(f,'four')+', '+s+' '+(s===1?'six':'sixes')+').'
 }
 const tests={'dot balls':b=>b.legalBall&&b.added===0,'dots':b=>b.legalBall&&b.added===0,'wides':b=>b.result==='Wd','no balls':b=>b.result==='Nb','extras':b=>!b.legalBall,'wickets':b=>b.wicket,'fours':b=>b.batRuns===4,'sixes':b=>b.batRuns===6}
 if(Object.hasOwn(tests,metric)){
  const v=count(segment,tests[metric])
  return prefix+v+' '+(v===1?(metric==='sixes'?'six':metric.slice(0,-1)):metric)+'.'
 }
 return answer(clean(text),rows)
}
