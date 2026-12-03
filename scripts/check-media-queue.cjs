/* Verify ordered background loading without requiring scrolling. */
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const base = process.env.PREVIEW_URL || 'http://127.0.0.1:8765/';

(async () => {
  const browser = await chromium.launch({headless:true,
    ...(process.env.CHROMIUM_PATH ? {executablePath:process.env.CHROMIUM_PATH} : {}),
    args:['--no-sandbox']});
  try {
    const page = await browser.newPage({viewport:{width:1440,height:1000}});
    const requests = [], errors = [];
    page.on('request', r => {if(r.url().includes('.mp4')) requests.push(r.url());});
    page.on('pageerror', e => errors.push(e.message));
    page.on('response', r => {if(r.status() >= 400) errors.push(`${r.status()} ${r.url()}`);});
    let release;
    const gate = new Promise(resolve => {release = resolve;});
    await page.route('**/assets/videos/hero/cable*.mp4', async route => {
      await gate;
      await route.continue();
    });
    await page.goto(base, {waitUntil:'domcontentloaded'});
    await page.waitForSelector('#video-grid video');
    await page.waitForTimeout(700);
    assert.ok(requests.length >= 4);
    assert.ok(requests.every(url => url.includes('/hero/') || url.includes('/trial-strip/')),
      'Only first-screen videos should start initially');
    await page.waitForFunction(() => {
      const video = document.querySelector('.trial-strip video');
      return video.currentTime > .1 && !video.paused;
    });
    assert.equal(await page.locator('#video-grid video[src]').count(), 0);
    release();
    await page.waitForFunction(() => [...document.querySelectorAll('video')].every(v =>
      v.hasAttribute('src') && v.readyState >= 2), {timeout:45000});
    assert.equal(await page.evaluate(() => scrollY), 0, 'All sections preload without scrolling');
    const batches = [['/hero/', '/trial-strip/'], ['/multiview/'], ['/Whiteboard/'], ['/simulation/']];
    const firstRequests = [...new Set(requests)];
    for (let i = 1; i < batches.length; i++) {
      const previous = firstRequests.map((u,j) => batches[i-1].some(part => u.includes(part)) ? j : -1).filter(j => j >= 0);
      const next = firstRequests.findIndex(u => batches[i].some(part => u.includes(part)));
      assert.ok(previous.length && next > Math.max(...previous), `Loading order: ${batches[i]}`);
    }
    assert.ok(await page.locator('.robot-demos video').evaluateAll(vs =>
      vs.every(v => v.muted && v.loop && v.playbackRate === 2 && !v.controls)));
    assert.deepEqual(errors, []);

    // An explicit selection bypasses a waiting batch and cancels its stale videos.
    const switching = await browser.newPage({viewport:{width:1440,height:1000}});
    let releaseSecond;
    const secondGate = new Promise(resolve => {releaseSecond = resolve;});
    await switching.route('**/assets/videos/hero/cable*.mp4', async route => {
      await secondGate;
      await route.continue();
    });
    await switching.goto(base, {waitUntil:'domcontentloaded'});
    await switching.waitForSelector('#video-grid video');
    await switching.evaluate(() => {window.oldComparison = [...document.querySelectorAll('#video-grid video')];});
    await switching.click('[data-task="charger"]');
    await switching.waitForFunction(() => [...document.querySelectorAll('#video-grid video')].every(v =>
      v.getAttribute('src')?.includes('charger-') && !v.paused && v.currentTime > .1));
    releaseSecond();
    await switching.waitForFunction(() => [...document.querySelectorAll('.task-gallery video')].every(v => v.readyState >= 2), {timeout:45000});
    assert.ok(await switching.evaluate(() => window.oldComparison.every(v => !v.isConnected && !v.hasAttribute('src'))));
    console.log(JSON.stringify({result:'passed', batches, checks:[
      'Only first-screen videos load while the first batch is pending',
      'Background plays without waiting for a stalled hero video',
      'Every later batch loads in order without scrolling',
      'Hero playback remains muted, looping and 2x',
      'Task selection bypasses the queue without reviving stale videos',
      'No page errors or failed HTTP responses',
    ]}, null, 2));
  } finally {
    await browser.close();
  }
})().catch(error => {console.error(error); process.exit(1);});
