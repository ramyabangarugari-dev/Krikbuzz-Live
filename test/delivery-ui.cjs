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
    p.setDefaultTimeout(30000)
    await p.addInitScript(()=>{
      window.flashes=[]
      new MutationObserver(()=>{
        const label=document.querySelector('#status')?.textContent
        if(label?.includes('Offline'))window.flashes.push(label)
      }).observe(document,{childList:true,subtree:true})
    })
    await p.goto(url)
    await p.waitForSelector('.ground')
    await p.waitForSelector('.risingBall',{state:'attached'})
    await p.click('#tabs [data-page=Overs]')
    await p.click('#content details summary')
    await p.waitForTimeout(3400)
    await p.locator('details .line').first().click()
    await p.waitForURL(/Replay/)
    await p.click('#tabs [data-page=Commentary]')
    await p.click('[data-action=filter][data-value=Deliveries]')
    await p.locator('#content .line').first().click()
    await p.waitForURL(/Replay/)
    await p.click('#tabs [data-page=Live]')
    await p.locator('#selector .fixture:not(.current) [data-action=switch]').first().click()
    await p.waitForURL(/match=/)
    await p.waitForSelector('#status .dot')
    assert.deepEqual(await p.evaluate(()=>window.flashes),[])
    assert.deepEqual(errors,[])
    console.log('PASS impact element, both replays, match switch')
  } finally {
    await browser?.close()
    server.kill()
  }
}
run().catch(e=>{console.error(e);process.exitCode=1})
