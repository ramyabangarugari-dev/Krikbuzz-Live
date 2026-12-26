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
      args:['--disable-gpu','--disable-dev-shm-usage'],
    })
    const p = await browser.newPage({
      viewport: { width: 320, height: 760 },
      isMobile: true,
      hasTouch: true,
    })
    const errors = []
    p.on('pageerror', (e) => {
      errors.push(e.message)
      console.log(e.message)
    })
    p.setDefaultTimeout(35000)
    await p.goto(url)
    await p.waitForSelector('#tour',{state:'hidden'})
    await p.waitForSelector('.ground')
    await p.evaluate(()=>navigator.serviceWorker.ready.then(()=>true))
    await p.evaluate(async()=>{
      const r=await fetch('/api/auth/signup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'Test Fan',email:'touch@example.org',password:'fixture123456'})})
      localStorage.setItem('session',await r.text())
    })
    await p.reload()
    await p.waitForSelector('.ground')
    await p.click('.actions [data-page=Predictions]')
    await p.waitForSelector('.ranges button:enabled')
    assert.equal(await p.locator('.medals').count(),3)
    assert.equal(await p.locator('.medals article').count(),12)
    const layout=await p.evaluate(()=>[document.body.scrollWidth<=innerWidth,...Array.from(document.querySelectorAll('.medals'),n=>n.scrollWidth>n.clientWidth && n.scrollHeight===n.clientHeight)])
    assert.ok(layout.every(Boolean),JSON.stringify(layout))
    await p.waitForFunction(()=>parseInt(document.querySelector('#arenaTimer')?.textContent.replace('~',''))>=10)
    await p.click('.ranges button:first-child')
    await p.click('.ranges button:nth-child(2)')
    assert.equal(await p.locator('.ranges [aria-pressed=true]').getAttribute('data-value'),'6-10')
    await p.click('[data-action=arenaConfirm]')
    await p.waitForSelector('.lockNote,.playing strong,.arenaReveal')
    if(process.env.PREVIEW)await p.screenshot({path:'/tmp/arena39.png',fullPage:true})
    await p.reload()
    await p.waitForSelector('.lockNote,.playing strong,.arenaReveal')
    await p.waitForSelector('.arenaReveal',{timeout:65000})
    assert.ok(await p.locator('.arena table').count())
    if(process.env.PREVIEW)await p.screenshot({path:'/tmp/arenaResult.png',fullPage:true})
    assert.deepEqual(errors,[])
    console.log('PASS 320px, independent badge rows, confirm, reload and reveal')
  } finally {
    await browser?.close()
    server.kill()
  }
}
run().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
