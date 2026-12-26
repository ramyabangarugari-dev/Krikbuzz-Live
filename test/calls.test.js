import test from 'node:test'
import assert from 'node:assert/strict'
import {deliver} from '../engine.js'
import {shortCall} from '../public/match.js'
test('Calls identify the players and distinguish dots from no-ball totals',()=>{
  const dot=deliver(null,0), nb=deliver(dot,'Nb')
  for(const [language,word,total] of [['te','పరుగు లేదు','నో బాల్, మొత్తం 5 పరుగులు'],['hi','कोई रन नहीं','नो बॉल, कुल 5 रन'],['en','Dot ball','No-ball, total 5 runs']]){
    const text=shortCall(dot,language)
    assert.ok(text.startsWith(dot.bowler) && text.indexOf(dot.batter)>0 && text.indexOf(word)>text.indexOf(dot.batter))
    assert.ok(shortCall({...nb,batRuns:4,added:5},language).includes(total))
    assert.match(shortCall(nb,language),/1/)
  }
})
test('Dismissal and end of over are announced together',()=>{
  let b=null
  for(let i=0;i<5;i++) b=deliver(b,0)
  assert.match(shortCall(deliver(b,'W',()=>0)),/Caught. Over complete/)
})
test('No-ball plus bat runs preserves the free hit, team total and strike',()=>{
  for(const n of [0,1,2,3,4,6]){
    const b=deliver(null,{result:'Nb',batRuns:n})
    assert.equal(b.runs,1+n)
    assert.equal(b.overRuns,1+n)
    assert.equal(b.legal,0)
    assert.equal(b.extras,1)
    const next=deliver(b,'W')
    assert.equal(next.wickets,0)
    assert.equal(next.batter===b.batter,n%2===0)
    assert.equal(next.label,b.label)
  }
})
