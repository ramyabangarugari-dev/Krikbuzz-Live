const origin=new URL(process.argv[2]||'http://127.0.0.1:8787')
if(!['localhost','127.0.0.1','[::1]'].includes(origin.hostname))throw Error('Test credentials are only for local development')
const data={email:'fan@example.test',handle:'demo_fan',name:'Demo Fan',password:'Krikbuzz!2026'}
const r=await fetch(new URL('/api/auth/signup',origin),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)})
if(!r.ok&&r.status!==409)throw Error('Local seed failed HTTP '+r.status)
console.log('Local test user: demo_fan or fan@example.test / Krikbuzz!2026')
