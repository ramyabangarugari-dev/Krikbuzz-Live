// Shared Miniflare v5 configuration for the local-only runner and disposable tests.
import {Miniflare} from 'miniflare'
import {resolve,join} from 'node:path'
import {readFileSync} from 'node:fs'
const files=['worker.mjs','community.mjs','ai.js','engine.js','intent.mjs','fixtures.js','core.mjs','clock.mjs','fans.mjs','public/rules.js','natural.mjs','cloud-ai.mjs','web-push.mjs']
export function createLocalRuntime({root,port=0,name='krikbuzz-test',workerSource,bindings={},compatibilityDate='2025-12-01',compatibilityFlags=['nodejs_compat'],persistencePath}){
 const modules=Object.fromEntries(files.map(path=>[path,{type:'esm',contents:path==='worker.mjs'&&workerSource!==undefined?workerSource:readFileSync(join(root,path),'utf8')}]))
 return new Miniflare({
  host:'127.0.0.1',port,enableDevRegistry:false,telemetry:{enabled:false},logRequests:false,
  ...(persistencePath?{resourcePersistencePath:persistencePath}:{}),
  workers:[{config:{
   name,compatibilityDate,compatibilityFlags,
   manifest:{mainModule:'worker.mjs',modulesRoot:root,modules},
   env:{...Object.fromEntries(Object.entries(bindings).map(([key,value])=>[key,{type:'text',value:String(value)}])),ROOMS:{type:'durable-object',worker:name,exportName:'Coordinator'},ASSETS:{type:'assets'}},
   exports:{Coordinator:{type:'durable-object',storage:'sqlite'}},
   assets:{directory:resolve(root,'public'),hasUserWorker:true,runWorkerFirst:true}
  },dev:{rootPath:root,unsafeRegisterWorker:false,stripCfConnectingIp:true}}]
 })
}
