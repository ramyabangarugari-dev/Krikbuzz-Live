import {createServer} from 'node:http'
import {randomBytes} from 'node:crypto'
import {once} from 'node:events'
export async function bridge(predict){
 const key=randomBytes(32).toString('hex')
 let active=0; const stats={offline:false,injected:0,requests:0,rejected:0,ms:[]}
 const queue=[]
 let timer
 async function flush(){
   clearTimeout(timer)
   const jobs=queue.splice(0,3)
   try{
     const grammar='root ::= '+jobs.map(j=>'('+j.rule+')').join(' ";" ')+'\n'
     const prompt='Rank three distinct highlight indices per innings. Prefer wickets, boundaries and variety. Rows are [index, wicket, bat runs, total runs, ball]. Keep innings separate. Return triples in input order separated by semicolons.'
     const output=await predict(prompt,JSON.stringify(jobs.map(j=>j.rows)),grammar)
     const parts=output.split(';')
     if(parts.length!==jobs.length)throw Error('Wrong recap count')
     jobs.forEach((job,i)=>{
       const part=parts[i],ids=part.split(',')
       if(!/^\d,\d,\d$/.test(part)||new Set(ids).size!==3||ids.some(x=>+x>=job.rows.length))job.reject(Error('Invalid recap indices'))
       else job.resolve(part)
     })
   }catch(e){jobs.forEach(j=>j.reject(e))}
 }
 function rank(data,rule){
   return new Promise((resolve,reject)=>{
     const rows=data.map((x,i)=>[i,Number(!!x.wicket),x.batRuns,x.totalRuns,x.ball])
     queue.push({rows,rule,resolve,reject})
     if(queue.length===3)void flush()
     else if(queue.length===1)timer=setTimeout(flush,90)
   })
 }
 const server=createServer(async(req,res)=>{
  if(req.method!=='POST'||req.url!=='/v1/chat/completions'||req.headers.authorization!=='Bearer '+key){res.writeHead(403).end();return}
  if(stats.offline){stats.injected++;res.writeHead(503).end();return}
  stats.requests++;if(active>=6){stats.rejected++;console.log("REJECT queue limit");res.writeHead(503).end();return}
  active++;const start=Date.now();let kind="format"
  try{
   let raw=''
   for await(const chunk of req){raw+=chunk;if(raw.length>16000)throw Error('Too large')}
   const [system,user]=JSON.parse(raw).messages
   let prompt=system.content,data=JSON.parse(user.content),rule,batch=false
   kind=prompt.includes('one-line')?'commentary':prompt.includes('highlight')?'summary':prompt.includes('allow or block')?'moderation':'classification'
   if(prompt.includes('one-line')){
    batch=Array.isArray(data)
    data=(batch?data:[data]).map(({result,totalRuns,wicket,length})=>({result,totalRuns,wicket,length}))
    rule=Array(data.length).fill('[a-e]').join(' ')
    prompt='Select a style letter per delivery. a batter, b bowler, c action, d length, e impact. Return '+data.length+' letters in order.'
   }else if(prompt.includes('allow or block'))rule='"allow" | "block"'
   else if(prompt.includes('intent classifier'))rule='rate top six four left balls last current need score unknown'.split(' ').map(x=>JSON.stringify(x)).join(' | ')
   else if(prompt.includes('highlight indices')&&data.length>=3&&data.length<=8){
     const indices=data.map((_,i)=>i)
     rule=indices.flatMap(i=>indices.filter(j=>j!==i).map(j=>JSON.stringify(i+','+j+',')+' ['+indices.filter(k=>k!==i&&k!==j).join('')+']')).join(' | ')
   }
   else throw Error('Unsupported test')
   let content=kind==="summary"?await rank(data,rule):await predict(prompt,JSON.stringify(data),'root ::= '+rule+'\n')
   if(kind==='summary')console.log('Validated summary indices',content,'ms',Date.now()-start)
   if(batch){
    if(!/^[a-e]+$/.test(content)||content.length!==data.length)throw Error('Invalid batch')
    content=JSON.stringify([...content].map((style,id)=>({id,style})))
   }
   res.setHeader('Content-Type','application/json')
   res.end(JSON.stringify({choices:[{message:{content}}]}))
  }catch(e){stats.rejected++;console.log("REJECT",kind,e.name,e.message.slice(0,80));res.writeHead(500).end()}
  finally{active--;stats.ms.push(Date.now()-start)}
 })
 server.listen(0,'127.0.0.1');await once(server,'listening')
 return {stats,url:'http://127.0.0.1:'+server.address().port+'/v1/chat/completions',key,close:()=>{server.close();server.closeAllConnections()}}
}
