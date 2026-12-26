import fs from 'node:fs';import {createHash} from 'node:crypto';import {resolve} from 'node:path';import {pathToFileURL} from 'node:url';
const hash=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex');
for(const [f,h] of Object.entries({'ai.js':'a3cbdec8d13f265b3c577d507971d5f070722c51a6ac8f7385585cace59e890a','engine.js':'5b6c55539cc9a091c44865c3fa99b997024773a9eb37817711d4d8f140ce0338'}))if(hash(f)!==h)throw Error('Unexpected '+f);
const files=['ai.js','engine.js','server.js','supervisor.js','package.json','package-lock.json'].filter(f=>fs.existsSync(f)),before=files.map(hash);
process.env.AI_KEY='';process.env.AI2_ENABLE='0';globalThis.fetch=()=>{throw Error('blocked')};const load=f=>import(pathToFileURL(resolve(f)).href);const {answer}=await load('ai.js'),{deliver}=await load('engine.js');
function make(r){let a=[];for(let i=0;i<240;i++)a.push(deliver(a.at(-1),i%120?0:r,()=>.4));return a}
const a=make(3),b=make(2),c=make(1),q='What is the current score?',no=/verify|ambiguous|specify|clarify/i;let issues=0;
async function check(label,h,s,re){const out=await answer(s,h);const ok=re.test(out);if(!ok)issues++;console.log(ok?'PASS':'REVIEW',label,s,out)}
for(const h of [a,b,c])await check('full',h,'Who won?',/tied/i);
for(const [s,h] of [[q,a.slice(0,121).map((x,i)=>i===120?{...x,runs:99}:x)],['Wickets remaining?',a.slice(0,7).map((x,i)=>i===6?{...x,wickets:9}:x)],['Runs in the last over?',a.slice(0,7).map((x,i)=>i===1?{...x,added:99}:x)]])await check("additional",h,s,no);
for(const n of [12,240]){let bad=0,t=performance.now();for(let i=0;i<200;i++)await Promise.all([a,b,c].map(async(h,j)=>{if(!(await answer(q,h.slice(0,n))).includes(`${3-j} run${j===2?"":"s"} for 0 wickets`))bad++}));console.log(n,'balls: 600 score calls, ms', (performance.now()-t).toFixed(2),'mismatches',bad);issues+=bad}
const p=a.slice(0,7).map((x,i)=>({...x,batter:i?'Ben Rao':'Arun Rao'}));await check('full name',p,'Runs in last over by Arun Rao?',/Arun Rao scored 3 runs/i);await check('surname',p,'Runs in last over by Rao?',no);
for(const i of [1,6])await check('contradiction row '+(i+1),p.map((x,j)=>j===i?{...x,runs:99}:x),q,no);
for(const [s,r] of [['How many wickets do they still have in hand?',/10 wickets/i],['What did they collect in the preceding over?',/\b3 runs/i],['How many deliveries remain in this over?',/5 balls/i]])await check('paraphrase',a.slice(0,7),s,r);
files.forEach((f,i)=>{if(hash(f)!==before[i])throw Error('Changed '+f)});console.log('Unchanged files:',files.length,'Review flags:',issues);if(issues)process.exitCode=2;
