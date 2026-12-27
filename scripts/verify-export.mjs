import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const dir=process.argv[2]
if(!dir)throw Error('Pass the backup directory')
const bytes=readFileSync(join(dir,'deliveries.json'))
assert.equal(createHash('sha256').update(bytes).digest('hex'),readFileSync(join(dir,'SHA256.txt'),'utf8').trim())
const data=JSON.parse(bytes),ids=['demo','cape','oval']
const reference=data.rooms.demo
for(const id of ids){
 const rows=data.rooms[id]
 assert.equal(rows.length,reference.length)
 for(let i=0;i<rows.length;i++){
  const b=rows[i]
  assert.equal(b.matchId,id);assert.equal(b.seq,reference[i].seq);assert.equal(b.at,reference[i].at)
  if(i)assert.equal(b.seq,rows[i-1].seq+1)
 }
 assert(!rows.length||rows.at(-1).seq===data.through)
}
console.log('PASS checksum and',reference.length*3,'ordered deliveries. This export covers delivery history, not account/secret recovery.')
