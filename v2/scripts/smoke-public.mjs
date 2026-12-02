// Run from v2 with Node 22.18+: node scripts/smoke-public.mjs [site-url]
// Set CHROME_PATH for a specific Chrome binary. Artifacts go in the system temp directory.
import assert from 'node:assert/strict';
import {mkdtemp, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright-core';

const site = new URL(process.argv[2] || 'https://jonghyun0000.github.io/project-poseidon/');
if (!['https:', 'http:'].includes(site.protocol)) throw new Error('Provide an HTTP(S) site URL');
const prefix = site.pathname.endsWith('/') ? site.pathname : site.pathname + '/';
site.pathname = prefix;
const out = await mkdtemp(join(tmpdir(), 'poseidon-public-smoke-'));
const report = {site:site.href, started:new Date().toISOString(), views:[], passed:false};
const browser = await chromium.launch(process.env.CHROME_PATH
  ? {executablePath:process.env.CHROME_PATH, headless:true}
  : {channel:'chrome', headless:true});
report.browser = browser.version();
const wait = {timeout:90000, polling:250};

async function checkViewport(name, viewport, touch) {
  const context = await browser.newContext({viewport, hasTouch:touch, isMobile:touch, deviceScaleFactor:1});
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  const run = {name,viewport,checks:[],httpErrors:[],failedRequests:[],abortedRequests:[],escapedPaths:[],consoleErrors:[],pageErrors:[],passed:false};
  report.views.push(run);
  const clean = raw => {
    try { const u=new URL(raw); return u.origin+u.pathname; } catch { return String(raw); }
  };
  page.on('pageerror', error => run.pageErrors.push(error.message));
  page.on('console', msg => { if (msg.type()==='error') run.consoleErrors.push(msg.text()); });
  page.on('response', res => {
    if (res.status()>=400) run.httpErrors.push({status:res.status(),url:clean(res.url())});
  });
  page.on('request', req => {
    const u=new URL(req.url());
    if (u.origin===site.origin && ['http:','https:'].includes(u.protocol) && !u.pathname.startsWith(prefix)) run.escapedPaths.push(u.pathname);
  });
  page.on('requestfailed', req => {
    const error=req.failure()?.errorText || 'unknown';
    const entry={url:clean(req.url()),error};
    (error.includes('ERR_ABORTED') ? run.abortedRequests : run.failedRequests).push(entry);
  });

  const step = async (label, task) => {
    const result = await task();
    run.checks.push({label, result:result ?? true});
  };
  const use = async selector => {
    const element=page.locator(selector).first();
    await element.scrollIntoViewIfNeeded();
    if (touch) await element.tap(); else await element.click();
  };
  const shot = label => page.screenshot({path:join(out,name+'-'+label+'.png')});
  const ready = (ship,quality) => page.waitForFunction(({ship,quality})=>{
    const p=window.__POSEIDON__;
    return p?.mission.shipId===ship && p.view==='helm' && p.render?.quality===quality
      && p.render.frames>0 && !p.render.contextLost && p.render.programPreparation.phase==='ready';
  },{ship,quality},wait);

  try {
    await step('load at project URL',async()=>{
      const response=await page.goto(site.href,{waitUntil:'domcontentloaded',timeout:90000});
      assert.ok(response?.ok(),'Entry HTML failed');
      assert.ok(new URL(page.url()).pathname.startsWith(prefix),'Unexpected project path');
      await ready('berlin','standard');
      assert.equal(await page.locator('#ship-select option').count(),12);
      return {http:response.status(),ships:12};
    });

    await step('fleet selection and quality',async()=>{
      await page.locator('#ship-select').selectOption('queen');
      await ready('queen','standard');
      assert.match(await page.locator('#ship-heading').innerText(),/Queen Mary 2/i);
      await page.locator('#quality').selectOption('high');
      await ready('queen','high');
      await page.locator('#ship-select').selectOption('berlin');
      await ready('berlin','high');
      await page.locator('#quality').selectOption('standard');
      await ready('berlin','standard');
    });

    await step('voyage lighting',async()=>{
      await page.locator('#scene-lighting').selectOption('voyage');
      await page.waitForFunction(()=>{
        const l=window.__POSEIDON__?.inspection?.lighting;
        return l?.mode==='voyage' && Number.isFinite(l.elevationDeg) && Number.isFinite(l.azimuthDeg)
          && document.querySelector('#lighting-reading')?.textContent.includes('UTC');
      },null,wait);
      const lighting=await page.locator('#lighting-reading').innerText();
      await page.locator('#scene-lighting').selectOption('studio');
      await page.waitForFunction(()=>window.__POSEIDON__?.inspection?.lighting?.mode==='studio',null,wait);
      return {reading:lighting};
    });

    await step('board Berlin Express and return to the exterior',async()=>{
      await use('#board-ship');
      const stage=page.locator('dialog[open] [data-stage][data-vessel="berlin"][data-position]');
      await stage.waitFor({state:'visible'});
      await stage.locator('canvas').first().waitFor({state:'visible'});
      const start=await stage.getAttribute('data-position');
      await shot('aboard');
      await use('dialog[open] [data-exit]');
      await page.locator('dialog.ship-interior-dialog[open]').waitFor({state:'hidden'});
      await ready('berlin','standard');
      return {position:start};
    });

    await step('route map and Busan harbor overlay',async()=>{
      await use('button[data-view="plan"]');
      await page.waitForFunction(()=>{
        const p=window.__POSEIDON__;
        return p?.view==='plan' && p.map?.ready && p.map.routePoints.length>1;
      },null,wait);
      await use('#harbor-busan');
      await page.waitForFunction(()=>{
        const m=window.__POSEIDON__?.map;
        return m?.harborPackId==='KRPUS-pilot' && m.harborFeatureCount>0;
      },null,wait);
      return await page.evaluate(()=>window.__POSEIDON__.map.harborFeatureCount);
    });

    await step('3D harbor comparison and return',async()=>{
      await use('button[data-view="harbor"]');
      await page.waitForFunction(()=>{
        const p=window.__POSEIDON__;
        return p?.view==='harbor' && p.harbor?.packId==='KRPUS-pilot' && p.inspection?.harborView;
      },null,wait);
      await use('#harbor-scale-ship');
      await page.waitForFunction(()=>window.__POSEIDON__?.inspection?.harborScale!=null,null,wait);
      await use('#harbor3d-singapore');
      await page.waitForFunction(()=>{
        const p=window.__POSEIDON__;
        return p?.view==='harbor' && p.harbor?.portName.includes('Singapore') && p.inspection?.harborView;
      },null,wait);
      await use('#harbor-exit');
      await ready('berlin','standard');
      await shot('helm');
    });
    run.passed = [run.httpErrors,run.failedRequests,run.escapedPaths,run.pageErrors,run.consoleErrors].every(errors=>errors.length===0);
  } catch (error) {
    run.error=error.message;
    await shot('failure').catch(()=>{});
  } finally {
    await context.close();
  }
}

try {
  console.log('Smoke artifacts:',out);
  await checkViewport('desktop',{width:1440,height:1000},false);
  await checkViewport('mobile',{width:390,height:844},true);
  report.passed = report.views.length===2 && report.views.every(v=>v.passed);
} finally {
  await browser.close();
  report.finished = new Date().toISOString();
  await writeFile(join(out,'result.json'),JSON.stringify(report,null,2)+'\n');
}
for (const run of report.views){
  console.log(run.name,run.passed?'PASS':'FAIL',run.checks.map(c=>c.label).join(', '));
  if(!run.passed) console.error(JSON.stringify({error:run.error,http:run.httpErrors,network:run.failedRequests,paths:run.escapedPaths,console:run.consoleErrors,page:run.pageErrors}));
}
if (!report.passed) process.exitCode=1;
