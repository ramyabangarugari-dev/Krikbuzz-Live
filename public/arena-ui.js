// The browser holds an unconfirmed choice only. Locks, results and badges come from SQLite.
const ranges=['0-5','6-10','11+']
const icons=['★','✦','♛','◆','◎','♜','⚡','100','↑','♕','◷','✪']
const rows=['Point milestones','Consistency','Special achievements']
const roundId=r=>[r.game,r.innings,r.over].join('/')
const lockIcon='<svg width="15" height="16" viewBox="0 0 20 22" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="9" width="14" height="11" rx="2"/><path d="M6 9V6a4 4 0 0 1 8 0v3M10 13v3"/></svg>'

export function arenaUI({api,esc,btn,link,latest,viewer,online,showing,paint,login,notice,teams}){
  let data, draft, busy=false, request=0, offset=0, skew=0, error=''
  const valid=()=>data && data.uid===viewer()
  const refresh=()=>{if(showing())paint()}
  async function load(){
    if(!showing())return
    const token=++request
    const start=Date.now()
    try{
      const response=await api('arena?limit=5&offset='+offset)
      if(token!==request || !showing() || response.uid!==viewer())return
      const old=valid()?data:null
      if(old && roundId(response.next)===roundId(old.next) && response.next.total<old.next.total)
        Object.assign(response.next,{percentages:old.next.percentages,total:old.next.total})
      skew=response.now-(start+Date.now())/2
      data=response
      error=''
      if(draft && (draft.round!==roundId(data.next)||data.next.bucket))draft=null
      refresh()
      const result=data.latestResult
      if(old && result && roundId(result)!==roundId(old.latestResult||{})){
        const reveal=document.querySelector('.arenaReveal')
        if(reveal && !document.body.classList.contains('still')&&!matchMedia('(prefers-reduced-motion: reduce)').matches)
          reveal.animate([{opacity:.4,transform:'translateY(6px)'},{opacity:1,transform:'translateY(0)'}],{duration:330})
        const earned=data.unlocked.filter(a=>!old.unlocked.some(x=>x.badge===a.badge))
        if(earned.length)notice('Unlocked · '+earned.map(a=>data.achievements.find(x=>x[0]===a.badge)[1]).join(', '))
      }
    }catch(e){
      if(token===request){error='Could not refresh the arena. Check your connection.';refresh()}
    }
  }
  function crowd(message){
    if(!showing()||!valid()||roundId(message)!==roundId(data.next)||message.total<=data.next.total)return
    data.next.total=message.total
    data.next.percentages=message.percentages
    refresh()

  }
  // Legal balls move the estimate forward. Extras extend it. Only the server can close a round.
  function onBall(b){
    if(!showing())return
    if(!valid()||error||b.inningsEnd||b.overEnd||!data.current||data.current.over!==b.over||data.game!==b.game){
      load()
      return
    }
    data.next.estimatedStart=b.at+2500*(7-b.legal%6)
  }
  document.addEventListener('visibilitychange',()=>{if(showing()&&!document.hidden)load()})
  function clock(){
    if(!valid() || !online())return 'Syncing'
    const seconds=Math.ceil((data.next.estimatedStart-Date.now()-skew)/1000)
    return seconds>0?'~'+seconds+'s':'Starting…'
  }
  setInterval(()=>{
    const timer=document.getElementById('arenaTimer')
    if(timer)timer.textContent=clock()
  },250)
  function boxes(round,closed=false){
    const chosen=round.bucket || (!closed && draft?.round===roundId(round)?draft.bucket:null)
    return '<div class="'+(closed?'frozen':'ranges')+' arenaBoxes">'+ranges.map((key,i)=>{
      const selected=chosen===key
      const name=key.replace('-','–')
      const pct=round.percentages[i]
      const open=closed?'<div class="fixedChoice" data-selected="'+selected+'">':
        '<button type="button" data-action="arenaChoose" data-value="'+key+'" aria-pressed="'+selected+'" '+
        (round.bucket||busy||!online()?'disabled':'')+'>'
      return open+'<strong>'+name+'</strong> runs'+
        '<span class="arenaPct">'+pct+'%</span><meter min="0" max="100" value="'+pct+'"></meter>'+
        '<small>'+(selected?'✓ Selected':'Fans')+'</small>'+(closed?'</div>':'</button>')
    }).join('')+'</div>'
  }
  function badgeRows(){
    return rows.map((name,i)=>'<h3>'+name+'</h3><div class="medals" tabindex="0" aria-label="'+name+'">'+
      data.achievements.slice(i*4,i*4+4).map(([id,title,rule],n)=>{
        const won=data.unlocked.some(a=>a.badge===id)
        return '<article class="'+(won?'earned':'')+'"><b aria-hidden="true">'+icons[i*4+n]+'</b><strong>'+title+'</strong><small>'+rule+'</small><span>'+(won?'✓ Unlocked':lockIcon+' Locked')+'</span></article>'
      }).join('')+'</div>').join('')
  }
  function verdict(p){
    return p.points<0?'Cancelled':p.points===10?'Correct':p.points===3?'One range away':'Two ranges away'
  }
  function resultLine(p){
    return '<div class="arenaReveal result'+p.points+'" role="status"><b>Game '+p.game+' · Inn '+p.innings+' · Over '+p.over+' · '+verdict(p)+'</b><br>Your pick '+p.bucket+' · '+
      (p.points<0?'Over unfinished or not played':p.actual+' runs · +'+p.points+' pts')+'</div>'
  }
  function history(){
    if(!data.history.length)return '<p>Your completed picks will appear here.</p>'
    return '<table><thead><tr><th>Over</th><th>Selected</th><th>Actual</th><th>Result</th></tr></thead><tbody>'+
      data.history.map(p=>'<tr><td>'+p.over+'<small>G'+p.game+' · Inn '+p.innings+'</small></td><td>'+p.bucket+'</td><td>'+(p.actual??'—')+
        '</td><td class="result'+p.points+'">'+(p.points<0?'Void':'+'+p.points+' pts')+'</td></tr>').join('')+'</tbody></table>'+
      (data.more?btn('Older results','arenaMore'):'')+(offset?btn('Newer results','arenaLess'):'')
  }
  function html(){
    const warning=error?'<p role="alert">'+error+'</p>'+btn('Retry','arenaRetry'):''
    if(!valid())return warning||'<p role="status">Loading the next over…</p>'
    const n=data.next
    const selected=draft?.round===roundId(n)?draft.bucket:null
    const result=data.latestResult
    const current=data.current
    const active=current?'<div class="playing"><b>In play · Over '+current.over+'</b> · Final fan split'+boxes(current,true)+
      (current.bucket?'<strong class="lockNote">'+lockIcon+' Prediction Successfully Locked · '+current.bucket+' runs</strong>':'No pick this over')+'</div>':''
    const confirm=n.bucket?'<div class="lockNote" role="status">'+lockIcon+' Prediction Successfully Locked</div>':
      !viewer()?btn('Sign in to confirm','arenaLogin','','primary'):
      '<button class="primary" data-action="arenaConfirm" '+(!selected||busy||!online()||error?'disabled':'')+'>'+
      (busy?'Saving…':selected?'Confirm & lock · '+selected+' runs':'Select a range to continue')+'</button>'
    return '<div class="arena">'+warning+
      '<section class="arenaHero"><div class="arenaMeta"><span>'+teams[n.innings-1]+' · Innings '+n.innings+' · Game '+n.game+'</span><span id="arenaTimer">'+clock()+'</span></div>'+
      '<h2>Over '+n.over+'</h2><p>How many runs will be scored in this over?</p>'+
      '<small>Includes extras. Estimated time until the first delivery.</small>'+boxes(n)+
      '<small>'+n.total+(n.total===1?' fan has':' fans have')+' locked in · '+(n.bucket?'Final for you':'Change your choice before confirming')+'</small>'+
      confirm+active+'</section>'+
      '<section><div class="arenaTotals"><div>All-time points · this fixture<b>'+data.total+'</b></div><div>Match rank<b>'+(data.rank?'#'+data.rank:'—')+'</b></div><div>Match points<b>'+data.matchPoints+'</b></div></div>'+
      '<p>Exact range <b>+10</b> · One range away <b>+3</b> · Two away <b>0</b></p>'+
      '<details><summary>How are points calculated?</summary><p>Example: if the over ends on 4 runs, choosing 0–5 earns 10 points, 6–10 earns 3, and 11+ earns 0. Only completed overs count. Free points only.</p></details>'+
      (result?resultLine(result):'')+'</section>'+
      '<section><h2>Your Achievements</h2><small>'+data.unlocked.length+' of 12 unlocked · Swipe each row</small>'+badgeRows()+'</section>'+
      '<section><h2>Top 10 · Game '+data.game+'</h2>'+
      (data.top.map((p,i)=>'<div class="leader '+(p.uid===viewer()?'me':'')+'"><span>'+(i+1)+'</span><strong>'+esc(p.name)+(p.uid===viewer()?' · You':'')+'</strong><b>'+p.points+' pts</b></div>').join('')||'<p>Waiting for the first scored entry.</p>')+
      link('Leaderboard','Full leaderboard →')+'</section>'+
      '<section><h2>Recent prediction results</h2>'+history()+'</section></div>'
  }
  async function action(name,value){
    if(name==='arenaLogin')return login()
    if(name==='arenaRetry')return load()
    if(!valid()||busy)return
    if(name==='arenaMore'||name==='arenaLess'){offset=Math.max(0,offset+(name==='arenaMore'?5:-5));return load()}
    const n=data.next
    if(!online()||n.bucket)return
    if(name==='arenaChoose'){
      draft={round:roundId(n),bucket:value}
      return refresh()
    }
    if(name!=='arenaConfirm'||!draft||draft.round!==roundId(n))return
    busy=true
    refresh()
    try{
      const {game,innings,over}=n
      const bucket=draft.bucket
      await api('predictions',{game,innings,over,bucket})
      if(valid() && roundId(data.next)===roundId(n))data.next.bucket=bucket
      draft=null
    }catch(e){notice(e.message)}
    finally{busy=false;refresh();await load()}
  }
  function reset(){data=draft=null;request++;offset=0;error=''}
  return {html,load,crowd,action,reset,onBall}
}
