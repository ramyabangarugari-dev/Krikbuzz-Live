// Optional browser regression. Run from the project directory with Playwright installed.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const { once } = require('node:events')
async function run() {
  const server = spawn(process.execPath, ['server.js'], {
    env: {
      ...process.env,
      PORT: '0',
      DB_PATH: ':memory:',
      AI_KEY: '',
      REDIS_URL: '',
    },
  })
  let browser
  try {
    const [log] = await once(server.stdout, 'data')
    const url = 'http://127.0.0.1:' + log.toString().trim().split(' ').at(-1)
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH || undefined,
    })
    const p = await browser.newPage({
      viewport: { width: 360, height: 760 },
      isMobile: true,
      hasTouch: true,
    })
    const errors = []
    p.on('pageerror', (e) => {
      errors.push(e.message)
      console.log(e.message)
    })
    p.setDefaultTimeout(12000)
    await p.goto(url)
    await p.waitForSelector('#tour',{state:'hidden'})
    await p.waitForSelector('.ground')
    await p.evaluate(()=>navigator.serviceWorker.ready.then(()=>true))
    await p.evaluate(async()=>{
      const r=await fetch('/api/auth/signup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'Test Fan',email:'touch@example.org',password:'fixture123456'})})
      localStorage.setItem('session',await r.text())
    })
    await p.reload()
    await p.waitForSelector('.fieldOver')
    await p.waitForSelector('.lastCall')
    if(process.env.PREVIEW) await p.screenshot({path:process.env.PREVIEW})
    await p.tap('.fieldOver button')
    await p.reload()
    await p.waitForSelector('.fieldOver button')
    assert.equal(await p.locator('.fieldOver div').count(),0)
    await p.tap('.fieldOver button')
    await p.tap('.actions [data-page="Fan chat"]')
    const input=p.locator('#chat input')
    await input.tap()
    await input.fill('Good shot')
    await p.tap('#chat button')
    assert.ok(await input.evaluate(el=>el===document.activeElement))
    await input.fill('Next draft')
    await p.waitForSelector('.bubble')
    assert.equal(await input.inputValue(),'Next draft')
    await p.tap('.media summary')
    await p.tap('[data-value="GIF: SIX"]')
    await p.waitForSelector('.bubble img')
    await p.waitForFunction(()=>document.querySelector('.bubble img').naturalWidth>0)
    await p.evaluate(()=>{
      const room=document.querySelector('#room')
      for(let i=0;i<16;i++) room.append(room.firstElementChild.cloneNode(true))
      scrollTo(0,room.getBoundingClientRect().top+scrollY+250)
    })
    await p.waitForFunction(()=>document.querySelector('.pauseChat').innerText!=='Pause')
    await p.evaluate(()=>scrollTo(0,0))
    await p.waitForFunction(()=>document.querySelector('.pauseChat').innerText==='Pause')
    assert.deepEqual(errors,[])
    console.log('PASS eye preference, one tap, input focus, next draft, GIF, auto resume')
  } finally {
    await browser?.close()
    server.kill()
  }
}
run().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
