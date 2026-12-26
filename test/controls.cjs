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
    await p.goto(url)
    await p.waitForSelector('#tour',{state:'hidden'})
    await p.waitForSelector('.ground')
    await p.evaluate(()=>navigator.serviceWorker.ready.then(()=>true))
    for(const width of [320,390]){
      await p.setViewportSize({width,height:740})
      await p.waitForTimeout(500)
      if(process.env.PREVIEW) await p.screenshot({path:'/tmp/stadium'+width+'.png'})
      assert.ok(await p.evaluate(()=>document.body.scrollWidth<=innerWidth))
      await p.click('#tabs [data-page=Commentary]')
      await p.waitForSelector('.audioLine button')
      assert.ok(await p.evaluate(()=>document.querySelector('.audioLine button').getBoundingClientRect().right<=innerWidth))
      await p.click('#tabs [data-page=Live]')
    }
    await p.click('[data-action=alerts]')
    await p.click('[data-action=follow]')
    await p.click('[data-action=alertPref]')
    assert.equal(await p.locator('[data-action=alertPref]').first().innerText(),'Off')
    await p.click('#tabs [data-page=Live]')
    await p.click('.actions [data-page=Predictions]')
    await p.waitForSelector('.ranges button')
    assert.equal(await p.locator('.ranges button').count(),3)
    await p.click('#content [data-page=Leaderboard]')
    for(const period of ['week','month','season','all','match']){
      await p.click('[data-value="'+period+'"]')
      await p.waitForSelector('.periods .primary[data-value="'+period+'"]')
    }
    await p.click('#tabs [data-page=Live]')
    await p.click('.actions [data-page="Ask the Match"]')
    for(const [question,expected] of [['Who will win the match?','winner'],['How many runs did an unknown player score?','player name'],['Top scorer?','View innings']]){
      await p.fill('#ask input',question)
      await p.click('#ask [type=submit]')
      await p.waitForFunction(t=>document.querySelector('#answers').innerText.includes(t),expected)
    }
    assert.doesNotMatch(await p.innerText('#answers'),/#\d/)
    assert.deepEqual(errors,[])
    console.log('PASS stadium, language row, alerts, picks, rankings, grounded answers and readable references')
  } finally {
    await browser?.close()
    server.kill()
  }
}
run().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
