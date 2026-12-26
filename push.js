import { fixtures } from './public/fixtures.js';
import webpush from 'web-push';
const {
  VAPID_PUBLIC_KEY,
  VAPID_PRIVATE_KEY,
  VAPID_CONTACT
} = process.env;
export const pushKey = VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY && VAPID_CONTACT ? VAPID_PUBLIC_KEY : '';
if (pushKey) webpush.setVapidDetails(VAPID_CONTACT, pushKey, VAPID_PRIVATE_KEY);
export function validSubscription(sub) {
  try {
    const u = new URL(sub.endpoint);
    const provider = ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com'].includes(u.hostname) || u.hostname.endsWith('.notify.windows.com');
    return provider && u.protocol === 'https:' && !u.port && !u.username && !u.password && Buffer.from(sub.keys.auth, 'base64url').length === 16 && Buffer.from(sub.keys.p256dh, 'base64url').length === 65;
  } catch {
    return false;
  }
}
// Called inside the delivery transaction. A crash cannot lose a committed alert job.
export function queueNotification(db,b) {
  if(!pushKey||(!b.wicket&&!b.finished))return;
  const [a,c]=fixtures[b.matchId];
  const result=b.runs>=b.target?c+' won by '+(10-b.wickets)+' wickets':b.runs===b.target-1?'Tie':a+' won by '+(b.target-1-b.runs)+' runs';
  const wicketText=a+' v '+c+' · '+b.battingTeam+' '+b.runs+'/'+b.wickets+' · '+b.commentary;
  const insert=db.prepare('INSERT OR IGNORE INTO push_outbox VALUES(?,?,?,?,0,?)');
  for(const item of db.prepare('SELECT * FROM subscriptions').all()){
    let sub;try{sub=JSON.parse(item.body)}catch{continue}
    if(sub.game!==b.game)continue;
    const final=b.finished&&sub.results!==false,wicket=b.wicket&&sub.wickets!==false;
    if(!final&&!wicket)continue;
    const data={match:b.matchId,game:b.game,seq:b.seq,title:final?'Final result':'Wicket',
      text:final?result+' · '+a+' '+(b.firstScore?.join('/')||b.target-1)+' · '+c+' '+b.runs+'/'+b.wickets+(wicket?' · '+b.commentary:''):wicketText};
    insert.run(b.seq,item.endpoint,item.uid,JSON.stringify(data),Date.now());
  }
}
export async function drainNotifications(db){
  if(!pushKey)return;
  const now=Date.now();
  db.exec('BEGIN IMMEDIATE');
  let jobs;
  try{
    db.prepare('DELETE FROM push_outbox WHERE attempts>=4 AND due<=?').run(now);
    jobs=db.prepare('SELECT * FROM push_outbox WHERE due<=? AND attempts<4 ORDER BY seq LIMIT 6').all(now);
    for(const j of jobs)db.prepare('UPDATE push_outbox SET due=?,attempts=attempts+1 WHERE seq=? AND endpoint=?').run(now+60000,j.seq,j.endpoint);
    db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e}
  const remove=j=>db.prepare('DELETE FROM push_outbox WHERE seq=? AND endpoint=?').run(j.seq,j.endpoint);
  await Promise.all(jobs.map(async j=>{
    const item=db.prepare('SELECT * FROM subscriptions WHERE endpoint=? AND uid=?').get(j.endpoint,j.uid);
    if(!item){remove(j);return;}
    const sub=JSON.parse(item.body), data=JSON.parse(j.payload);
    if(sub.game!==data.game||(data.title==='Final result'&&sub.results===false)||(data.title==='Wicket'&&sub.wickets===false)){remove(j);return;}
    try{
      await webpush.sendNotification(sub,j.payload,{TTL:60,timeout:5000});
      remove(j);
    }catch(e){
      if([404,410].includes(e.statusCode)){db.prepare('DELETE FROM subscriptions WHERE endpoint=? AND uid=?').run(j.endpoint,j.uid);remove(j);}
      else if(e.statusCode>=400&&e.statusCode<500&&![408,429].includes(e.statusCode))remove(j);
    }
  }));
}
