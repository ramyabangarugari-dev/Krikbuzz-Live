import test from 'node:test';import assert from 'node:assert/strict';import {deliver} from './engine.js';
process.env.AI_KEY='';process.env.AI2_ENABLE='0';let calls=0;globalThis.fetch=()=>{calls++;throw Error('blocked')};const {answer}=await import('./ai.js');
const h=[];for(let i=0;i<240;i++)h.push(deliver(h.at(-1),i%120===0?3:0,()=>.4));
function check(n,q,re,patch={}){const rows=h.slice(0,n);rows[n-1]={...rows.at(-1),...patch};test(`${n} ${q} ${Object.keys(patch)}`,async()=>{assert.match(await answer(q,rows),re);assert.equal(calls,0)})}
for(const a of [[1,'Last ball?',/3 runs/],[1,'Run rate?',/18\.00/],[12,'Run rate?',/1\.50/],[1,'Who will win?',/verify/],[1,'Current bowler?',/Vijay/],[6,'Current bowler?',/not confirmed|unconfirmed|not yet/i],[240,'Who won?',/tied/i],[240,'Run rate?',/0\.15/]])check(...a);
for(const n of [2,5,7,11,119,121,126,239]){check(n,'What is the current score?',/\b3 runs for 0 wickets/);check(n,'Wickets remaining?',/\b10 wickets remaining/)}
for(const [k,v] of [['game',undefined],['seq',0],['innings',3],['runs',-1],['runs',3.5],['wickets',12],['legal',121],['battingTeam','']])check(2,'What is the current score?',/can.t verify/i,{[k]:v});
