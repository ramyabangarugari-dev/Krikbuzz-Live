import test from 'node:test'
import assert from 'node:assert/strict'
import {deliver} from './engine.js'
import {answer} from './ai.js'
const hist=(...values)=>values.reduce((a,v)=>{a.push(deliver(a.at(-1),v,()=>.4));return a},[])
const zeros=Array(119).fill(0),first=[3,...zeros],tie=hist(...first,...first),live=tie.slice(0,121)
const change=(a,i,p)=>a.map((x,j)=>j===i?{...x,...p}:x)
const check=(label,a,re=/verify/,q='Who won?')=>test(label,async()=>assert.match(await answer(q,a),re))
check('tie',tie,/tied/)
for(const [k,v] of Object.entries({target:3,wickets:11,battingTeam:'AUS',innings:1,legal:118,seq:239}))check(k,change(tie,239,{[k]:v}))
check('missing target',change(tie,239,{target:null}))
check('early',change(live,120,{finished:true,inningsEnd:true}))
check('gap',tie.filter((_,i)=>i!==8));check('duplicate',[tie[0],...tie]);check('partial',tie.slice(1))
check('margin',hist(...first,1,...zeros),/won by 2 runs/)
check('extras',hist(...first,'Wd','Nb',2),/won by 10 wickets/)
check('all out',hist(...Array(10).fill('W'),1),/won by 10 wickets/)
check('target',live,/Target 4/,'Target?')
check('false live target',change(live,120,{target:3}),/verify/,'Target?')
check('previous game',hist(...first,...first,...first,4),/Game 2 .*won by 10 wickets/)
check('first innings score',tie,/3 runs for 0 wickets/,'First innings score?')
