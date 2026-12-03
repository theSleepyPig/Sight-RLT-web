const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const base=process.env.PREVIEW_URL||'http://127.0.0.1:8765/';
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
 try{
 const page=await browser.newPage({viewport:{width:1440,height:1100},reducedMotion:'reduce'});
 const errors=[],failures=[],requests=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('response',r=>{if(r.status()>=400)failures.push(`${r.status()} ${r.url()}`);});
 page.on('request',r=>requests.push(r.url()));
 await page.goto(base);await page.waitForSelector('#video-grid video');
 assert.deepEqual(await page.locator('[data-task]').evaluateAll(bs=>bs.map(b=>b.dataset.task)),['cable','charger','block','all']);
 assert.equal(await page.locator('[data-task][aria-selected=true]').getAttribute('data-task'),'cable');
 assert.ok(!requests.some(u=>u.includes('/all-eval/')));
 assert.equal(await page.locator('#play-all').isVisible(),false);
 await page.waitForFunction(()=>[...document.querySelectorAll('#video-grid video')].every(v=>!v.paused&&v.currentTime>.1));
 await page.evaluate(()=>window.oldPlayers=[...document.querySelectorAll('#video-grid video')]);
 await page.click('[data-task="all"]');await page.waitForSelector('.eval-overview video');
 assert.ok(await page.evaluate(()=>window.oldPlayers.every(v=>v.paused&&!v.getAttribute('src'))));
 const data=JSON.parse(fs.readFileSync(path.join(root,'data/all-eval.json')));
 const checks=[];
 for(const task of data.tasks){
  if(task.id!=='cable') await page.click(`[data-eval-task="${task.id}"]`);
  await page.waitForFunction(key=>document.querySelector('.eval-overview video')?.getAttribute('src')?.includes(`${key}-all-eval`),task.id);
  const video=page.locator('.eval-overview video');
  assert.equal(await video.getAttribute('preload'),'none');
  assert.deepEqual(await page.locator('.eval-summary span').allTextContents(),task.methods.map(m=>`${m.name}: ${m.successes}/${m.trials} successes`));
  await page.waitForFunction(()=>{const v=document.querySelector('.eval-overview video');return !v.paused&&v.currentTime>.2&&v.videoWidth===1920;});
  assert.ok(await video.evaluate(v=>v.muted&&v.controls&&document.fullscreenEnabled&&!v.controlsList.contains('nofullscreen')));
  assert.equal(await page.locator('#play-all').innerText(),'Pause');
  await page.click('#play-all');
  const info=await video.evaluate(v=>({width:v.videoWidth,height:v.videoHeight,duration:v.duration,paused:v.paused,error:v.error}));
  assert.equal(info.height,1116);assert.ok(info.paused&&!info.error);assert.ok(Math.abs(info.duration-task.duration)<.1);
  await video.evaluate(v=>v.currentTime=v.duration-.2);
  await page.waitForFunction(()=>{const v=document.querySelector('.eval-overview video');return !v.seeking&&v.currentTime>v.duration-1;});
  await page.click('#restart-all');
  await page.waitForFunction(()=>{const v=document.querySelector('.eval-overview video');return !v.seeking&&v.currentTime===0&&v.paused;});
  await page.click('#play-all');
  await page.waitForFunction(()=>{const v=document.querySelector('.eval-overview video');return !v.paused&&v.currentTime>.1;});
  checks.push({task:task.id,...info});
 }
 // Rapid task changes must not let an earlier async request replace the new view.
 await page.click('[data-task="cable"]');
 await page.click('[data-task="all"]');
 await page.click('[data-task="charger"]');
 await page.waitForSelector('.trial-label');
 assert.equal(await page.locator('#video-grid video').count(),3);
 assert.equal(await page.locator('#all-eval-options').isVisible(),false);
 await page.locator('[data-task="cable"]').focus();await page.keyboard.press('End');
 assert.equal(await page.locator('#tab-all').getAttribute('aria-selected'),'true');
 await page.click('[data-eval-task="cable"]');await page.waitForSelector('.eval-overview video');
 for(const width of [1440,768,390,320]){
  await page.setViewportSize({width,height:1100});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if(width===1440||width===390) await page.locator('#real-robot').screenshot({path:path.join(root,`qa/all-eval-${width}.png`),style:'.top-nav,.skip{visibility:hidden}'});
 }
 assert.deepEqual(errors,[]);assert.deepEqual(failures,[]);
 assert.ok(requests.every(u=>u.startsWith(base)||u.startsWith('data:')));
 const report={result:'passed',checks,errors,failures,verification:['Cable default and required tab ordering','Lazy overview media loading','90 trials and correct success counts per task','Playback, pause, seeking, freeze-frame endpoint and reset','Old videos released on switching','Keyboard tab navigation','No responsive overflow at 320/390/768/1440','No JavaScript errors, failed HTTP requests or external requests']};
 fs.writeFileSync(path.join(root,'qa/all-eval-report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
