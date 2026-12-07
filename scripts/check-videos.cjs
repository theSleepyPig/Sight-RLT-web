/* Exercise actual decoding, seeking and controls, not just media URLs. */
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'data/videos.json')));
const base = process.env.PREVIEW_URL || 'http://127.0.0.1:8765/';

(async () => {
  const browser = await chromium.launch({headless: true, executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox']});
  try {
    const page = await browser.newPage({viewport: {width: 1440, height: 1100}, reducedMotion: 'reduce'});
    const errors = [], checked = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(base);
    await page.waitForSelector('#video-grid video');
    for (const task of manifest.tasks) {
      await page.click(`[data-task="${task.id}"]`);
      assert.equal(await page.locator('#video-grid .camera-captions span').count(), task.id === 'cable' ? 6 : 9);
      assert.deepEqual(await page.locator('#video-grid .trial-label').allTextContents(), task.clips.map(c => `Episode ${c.trial}`));
      {
        assert.equal(await page.locator('#video-note').textContent(), '');
        const cards = await page.locator('#video-grid .video-card').evaluateAll(nodes => nodes.map(n => {
          const r = n.getBoundingClientRect(); return {x:r.x, y:r.y, bottom:r.bottom};
        }));
        assert.ok(cards.every(c => Math.abs(c.y - cards[0].y) < 1));
        assert.ok(cards[0].x < cards[1].x && cards[1].x < cards[2].x);
        assert.ok(cards[0].bottom - cards[0].y < 700);
      }
      assert.equal(await page.locator('#play-all').isVisible(), false);
      await page.waitForFunction(() => [...document.querySelectorAll('#video-grid video')].every(v => v.currentTime > .15 && v.videoWidth > 0 && !v.paused));
      assert.ok(await page.locator('#video-grid video').evaluateAll(vs => vs.every(v => !v.controls && !v.loop && !v.error)));
      const state = await page.locator('#video-grid video').evaluateAll(vs => vs.map(v => ({src: v.getAttribute('src'), duration: v.duration, width: v.videoWidth, height: v.videoHeight})));
      state.forEach((v, i) => {
        assert.equal(v.src, task.clips[i].src);
        assert.equal(v.width, task.clips[i].width);
        assert.equal(v.height, task.clips[i].height);
        assert.ok(Math.abs(v.duration - task.clips[i].duration) < .04);
      });
      // Finish the two shorter clips first. They must stay at the end while the longest plays.
      await page.locator('#video-grid video').evaluateAll(vs => {
        const longest = vs.reduce((a,b) => a.duration > b.duration ? a : b);
        vs.filter(v => v !== longest).forEach(v => { v.currentTime = v.duration - .1; });
      });
      await page.waitForFunction(() => [...document.querySelectorAll('#video-grid video')].filter(v => v.ended).length === 2);
      await page.locator('#video-grid video').evaluateAll(vs => {
        const last = vs.find(v => !v.ended); last.currentTime = last.duration - .1;
      });
      const playingTogether = () => {
        const vs = [...document.querySelectorAll('#video-grid video')];
        const times = vs.map(v => v.currentTime);
        return vs.every(v => !v.paused && !v.seeking && v.currentTime > .05 && v.currentTime < 1) &&
            Math.max(...times) - Math.min(...times) < .12;
      };
      await page.waitForFunction(playingTogether);
      await page.locator('#video-grid video').evaluateAll(vs => vs.forEach(v => { v.currentTime = v.duration * .6; }));
      await page.click('#restart-all');
      await page.waitForFunction(playingTogether);
      checked.push({task: task.id, videos: state});
    }
    // A view/task change releases the previous players, including active ones.
    await page.waitForFunction(() => [...document.querySelectorAll('#video-grid video')].every(v => !v.paused));
    await page.evaluate(() => {window.previousVideos = [...document.querySelectorAll('#video-grid video')];});
    await page.click('[data-task="block"]');
    assert.ok(await page.evaluate(() => window.previousVideos.every(v => v.paused && !v.getAttribute('src'))));
    await page.locator('#real-robot').screenshot({path: path.join(root, 'qa/real-robot-desktop.png'), style: '.top-nav,.skip{visibility:hidden}'});
    for (const width of [768, 390, 320]) {
      await page.setViewportSize({width, height: 900});
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (width === 390) await page.locator('#real-robot').screenshot({path: path.join(root, 'qa/real-robot-mobile.png'), style: '.top-nav,.skip{visibility:hidden}'});
    }
    assert.deepEqual(errors, []);
    fs.writeFileSync(path.join(root, 'qa/videos-report.json'), JSON.stringify({result: 'passed', checked, errors}, null, 2));
    console.log(`Passed: ${checked.length} tasks, 9 decoded multi-camera videos, seeking, group controls, view changes, responsive layout.`);
  } finally { await browser.close(); }
})().catch(e => {console.error(e); process.exit(1);});
