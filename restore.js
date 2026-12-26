// Restore to a new folder only. Source snapshots and live databases stay intact.
import {DatabaseSync} from 'node:sqlite'
import {copyFileSync,constants,existsSync,mkdirSync,readdirSync,mkdtempSync,renameSync,rmSync} from 'node:fs'
import {join,resolve,dirname,basename} from 'node:path'
import {fixtures} from './public/fixtures.js'
const [, ,source,target]=process.argv
if(!source||!target)throw Error('Usage: node restore.js snapshots new-directory')
const files=[]
for(const room of Object.keys(fixtures)){
  const dir=join(resolve(source),room)
  if(room!=='demo'&&!existsSync(dir))continue
  const file=readdirSync(dir).filter(x=>/^match-\d+\.db$/.test(x)).sort().at(-1)
  if(!file)throw Error('Missing snapshot for '+room)
  const path=join(dir,file)
  const db=new DatabaseSync(path,{readOnly:true})
  try{
    const range=db.prepare('SELECT count(*) AS count,min(seq) AS first,max(seq) AS last FROM balls').get();
    if(db.prepare('PRAGMA quick_check').get().quick_check!=='ok'||!range.count||range.first!==1||range.count!==range.last)
      throw Error('Invalid match snapshot for '+room)
  }finally{db.close()}
  files.push([path,join(target,'krikbuzz.db'+(room==='demo'?'':'.'+room))])
}
const resolved=resolve(target);
if(existsSync(resolved))throw Error('Restore target already exists');
const staging=mkdtempSync(join(dirname(resolved),'.krikbuzz-restore-'));
try{
  for(const [src,dest] of files)copyFileSync(src,join(staging,basename(dest)),constants.COPYFILE_EXCL);
  if(existsSync(resolved))throw Error('Restore target already exists');
  renameSync(staging,resolved);
}catch(e){rmSync(staging,{recursive:true,force:true});throw e}
console.log('Staged databases:',files.map(([,dest])=>dest))
