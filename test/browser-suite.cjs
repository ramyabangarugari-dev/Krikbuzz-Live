// Optional browser regression runner; requires Playwright and a working Chromium.
const {spawnSync}=require('node:child_process')
const suites=['fresh','controls','delivery-ui','arena','bonus','touch','views','mobile','switch','design']
let failed=0
for(const name of suites){
  console.log('\n=== '+name+' ===')
  const p=spawnSync(process.execPath,['test/'+name+'.cjs'],{stdio:'inherit',env:process.env,timeout:120000})
  if(p.status!==0){failed++;console.error(name+' failed or could not launch',p.error?.message||p.status)}
}
console.log((suites.length-failed)+'/'+suites.length+' browser suites passed')
process.exitCode=failed?1:0
