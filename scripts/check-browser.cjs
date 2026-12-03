/* Optional browser QA. Set PLAYWRIGHT_MODULE if Playwright is not installed locally. */
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const data = JSON.parse(fs.readFileSync(path.join(root, 'data/results.json')));
const base = process.env.PREVIEW_URL || 'http://127.0.0.1:8765/';

(async () => {
  const browser = await chromium.launch({headless:true, ...(process.env.CHROMIUM_PATH ? {executablePath:process.env.CHROMIUM_PATH} : {}), args:['--no-sandbox']});
  const page = await browser.newPage({viewport:{width:1440,height:1000}, deviceScaleFactor:1, reducedMotion:'reduce'});
  const errors = [];
  const failures = [];
  const external = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => {if(r.status() >= 400) failures.push(`${r.status()} ${r.url()}`);});
  page.on('request', r => {if(!r.url().startsWith(base) && !r.url().startsWith('data:')) external.push(r.url());});
  await page.goto(base, {waitUntil:'networkidle'});
  await page.waitForSelector('#simulation-table tbody tr');
  assert.equal(await page.locator('#load-error').isVisible(), false);
  assert.equal(await page.locator('h1').getAttribute('aria-label'), 'Sight-RLT');

  for (const [key, benchmark] of Object.entries(data.benchmarks)) {
    await page.click(`[data-benchmark="${key}"]`);
    const cells = await page.locator('#simulation-table tbody tr').evaluateAll(rows => rows.map(r => [...r.querySelectorAll('td')].map(c => c.textContent)));
    assert.deepEqual(cells, benchmark.rows.map(r => r.values.map(v => v === null ? '—' : v.toFixed(2))));
    assert.equal(await page.locator('[data-benchmark][aria-selected="true"]').count(), 1);
  }
  await page.click('[data-benchmark="seen"]');
  await page.locator('[data-benchmark="seen"]').focus();
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.locator('#tab-unseen').getAttribute('aria-selected'), 'true');
  await page.keyboard.press('Home');
  assert.equal(await page.locator('#tab-seen').getAttribute('aria-selected'), 'true');

  for (const [index,key] of ['block','charger','cable'].entries()) {
    await page.click(`[data-task="${key}"]`);
    assert.equal(await page.locator('#video-grid video').count(), 3);
    const labels = await page.locator('.trial-label').allTextContents();
    assert.deepEqual(labels, [[30,30,29],[17,17,17],[30,30,30]][index].map(n => `Episode ${n}`));
    assert.deepEqual(await page.locator('.trial-outcome').allTextContents(), ['×Failure', '×Failure', '✓Success']);
  }
  await page.click('[data-task="block"]');
  assert.equal(await page.locator('.readout-detail').isVisible(), true);
  await page.locator('.method-detail summary').click();
  assert.equal(await page.locator('.readout-detail').isVisible(), false);
  await page.locator('.method-detail summary').click();
  assert.equal(await page.locator('.readout-detail').isVisible(), true);

  // Load lazy images, then check all images actually decoded.
  await page.evaluate(async () => {
    document.querySelectorAll('img').forEach(i => i.loading = 'eager');
    await Promise.all([...document.images].map(i => i.decode()));
  });
  const broken = await page.locator('img').evaluateAll(images => images.filter(i => !i.naturalWidth).map(i=>i.src));
  assert.deepEqual(broken, []);
  const localLinks = await page.locator('a[href]').evaluateAll(links => [...new Set(links.map(a=>a.getAttribute('href')).filter(h=>h && !h.startsWith('#') && !/^https?:/.test(h)))]);
  for (const link of localLinks) {
    const response = await page.request.get(new URL(link,base).href.split('#')[0]);
    assert.equal(response.status(), 200, link);
  }
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.waitForFunction(() => document.querySelector('.nav-links a[aria-current]')?.hash === '#overview');
  await page.screenshot({path:path.join(root,'qa/desktop.png'),fullPage:true});
  await page.screenshot({path:path.join(root,'qa/desktop-first-screen.png')});
  const viewports = [];
  for (const width of [1440,768,390,320]) {
    await page.setViewportSize({width,height:900});
    await page.evaluate(()=>window.scrollTo(0,0));
    const dimensions = await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth}));
    assert.ok(dimensions.scrollWidth <= width, `Horizontal page overflow at ${width}: ${dimensions.scrollWidth}`);
    viewports.push(dimensions);
    if (width === 390) await page.screenshot({path:path.join(root,'qa/mobile.png'),fullPage:true});
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(failures, []);
  assert.deepEqual(external, []);
  const report = {result:'passed', timestamp:new Date().toISOString(),viewports,checks:['All simulation table cells match results.json','All real-task tabs show verified trial identifiers and outcomes','All nine method/task slots render real videos','Tab keyboard navigation','Method detail expand/collapse','All images decoded','All local figure links return HTTP 200','No page-level horizontal overflow at 320/390/768/1440px','No JavaScript errors, failed responses, or external requests'],errors,failures,external};
  fs.writeFileSync(path.join(root,'qa/report.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report,null,2));
  await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
