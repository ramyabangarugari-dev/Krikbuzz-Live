import test from 'node:test'
import assert from 'node:assert/strict'
import {deliver} from '../engine.js'
import {answer} from '../ai.js'
const hist=(...values)=>values.reduce((a,v)=>{a.push(deliver(a.at(-1),v,()=>.4));return a},[])
const zeros=Array(119).fill(0),first=[3,...zeros],tie=hist(...first,...first),live=tie.slice(0,121)
for(const [q,a,re] of [['Target?',tie,/Target 4\.$/],['What was the target?',tie,/Target 4\.$/],['Runs required?',tie,/Match finished\.$/],['Target?',hist(...first,4),/Target 4\.$/],['Target?',tie.map((x,i)=>i===239?{...x,target:3}:x),/verify/]])test('Historical '+q+' '+a.length+' '+re,async()=>assert.match(await answer(q,a),re))
