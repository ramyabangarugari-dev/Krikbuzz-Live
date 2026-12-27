import assert from 'node:assert/strict'
import {encryptPush,deliverPush,validSubscription,configured} from '../web-push.mjs'
const enc=new TextEncoder(),dec=new TextDecoder()
const client=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits'])
const pub=Buffer.from(await crypto.subtle.exportKey('raw',client.publicKey))
const auth=crypto.getRandomValues(new Uint8Array(16))
const sub={endpoint:'https://fcm.googleapis.com/fcm/send/test-only',keys:{p256dh:pub.toString('base64url'),auth:Buffer.from(auth).toString('base64url')}}
const hkdf=async(k,salt,info,len)=>crypto.subtle.deriveBits({name:'HKDF',hash:'SHA-256',salt,info},await crypto.subtle.importKey('raw',k,'HKDF',false,['deriveBits']),len*8)
const text='{"title":"Wicket","text":"Test alert"}'
const wire=await encryptPush(sub,text)
const salt=wire.subarray(0,16),length=wire[20],sender=wire.subarray(21,21+length)
const secret=await crypto.subtle.deriveBits({name:'ECDH',public:await crypto.subtle.importKey('raw',sender,{name:'ECDH',namedCurve:'P-256'},false,[])},client.privateKey,256)
const ikm=await hkdf(secret,auth,Buffer.concat([enc.encode('WebPush: info\0'),pub,sender]),32)
const cek=await hkdf(ikm,salt,enc.encode('Content-Encoding: aes128gcm\0'),16)
const nonce=await hkdf(ikm,salt,enc.encode('Content-Encoding: nonce\0'),12)
const clear=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:nonce},await crypto.subtle.importKey('raw',cek,'AES-GCM',false,['decrypt']),wire.subarray(21+length)))
assert.equal(clear.at(-1),2);assert.equal(dec.decode(clear.slice(0,-1)),text)
assert.equal(wire.readUInt32BE(16),4096)
assert.equal(validSubscription({...sub,endpoint:'http://127.0.0.1/'}),false)
assert.equal(validSubscription({...sub,endpoint:'https://fcm.googleapis.com.evil.test/'}),false)
const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify'])
const jwk=await crypto.subtle.exportKey('jwk',pair.privateKey)
const env={VAPID_PUBLIC_KEY:Buffer.from(await crypto.subtle.exportKey('raw',pair.publicKey)).toString('base64url'),VAPID_PRIVATE_KEY:jwk.d,VAPID_CONTACT:'mailto:test@example.test'}
assert(configured(env))
let seen=false
assert.equal(await deliverPush(env,sub,{title:'Wicket'},async (url,options)=>{
 assert.equal(url,sub.endpoint);assert.equal(options.redirect,'error')
 const token=options.headers.authorization.match(/^vapid t=([^,]+), k=/)[1].split('.')
 const claims=JSON.parse(Buffer.from(token[1],'base64url'))
 assert.equal(claims.aud,'https://fcm.googleapis.com')
 assert(await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},pair.publicKey,Buffer.from(token[2],'base64url'),enc.encode(token.slice(0,2).join('.'))))
 seen=true;return new Response(null,{status:201})
}),201);assert(seen)
console.log('PASS RFC 8291 encryption/decryption, VAPID signature and push endpoint restrictions (no external notification)')
