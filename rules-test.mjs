import assert from 'node:assert/strict'
import {handleOK,passOK,nameOK} from './public/rules.js'
for(const v of ['a.1','FAN_07','fan-22','old_name'])assert(handleOK(v))
for(const v of ['foo bar',' fff','aa','...','x#y','foo ','x'.repeat(25)])assert(!handleOK(v))
for(const v of ['Aa12345!','New1@fan','Good!98765'])assert(passOK(v))
for(const v of ['Aa1234!','aaa1234!','AAA1234!','ABCDefg!','Aa123456','Abc 1234'])assert(!passOK(v))
for(const v of ['K','మా ఆట 🏏',"A. O'Neil 👋"])assert(nameOK(v))
assert(!nameOK('   '))
console.log('PASS live signup rules, symbols, whitespace and Unicode names')
