const [url,identifier]=process.argv.slice(2)
const key=process.env.KRIKBUZZ_ADMIN_BOOTSTRAP
if(!url||!identifier||!key)throw Error('Set private KRIKBUZZ_ADMIN_BOOTSTRAP and pass URL plus username/email')
const u=new URL(url)
if(u.protocol!=='https:'&&!['localhost','127.0.0.1'].includes(u.hostname))throw Error('Use HTTPS')
const r=await fetch(new URL('/api/admin/promote',u),{method:'POST',headers:{'content-type':'application/json','x-admin-key':key},body:JSON.stringify({identifier}),redirect:'error',signal:AbortSignal.timeout(15000)})
if(!r.ok)throw Error('Promotion failed HTTP '+r.status)
console.log('Administrator role assigned. Sign in again.')
