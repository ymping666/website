import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {siteBase} from './config.mjs';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');

const base=process.env.TEST_URL || `http://127.0.0.1:${process.env.PORT || 4173}${siteBase()}`;
const server=process.env.TEST_URL ? null : spawn(process.execPath,['scripts/serve.mjs'],{env:process.env,stdio:['ignore','pipe','inherit']});
let browser;
try {
  if(server) await new Promise((resolve,reject)=>{server.stdout.once('data',resolve);server.once('error',reject);server.once('exit',code=>reject(Error(`server exited ${code}`)));});
  browser=await chromium.launch({headless:true,...(process.env.BROWSER_EXECUTABLE ? {executablePath:process.env.BROWSER_EXECUTABLE} : {})});
  for(const [prefix,language] of [['','en'],['zh/','zh']]) {
    const page=await browser.newPage();
    await page.addInitScript(()=>{
      window.recordedEvents=[];
      window.gtag=(...args)=>window.recordedEvents.push(args);
      window.Worker=class {
        postMessage({requestId,tests,mode}) {
          const rows=tests.map(()=>({pass:mode==='submit'}));
          setTimeout(()=>this.onmessage({data:{type:'results',requestId,results:rows}}),0);
        }
        terminate() {}
      };
    });
    await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(base).origin?route.continue():route.abort());
    await page.goto(`${base}${prefix}problems/stable-softmax/`);
    await page.evaluate(()=>{window.gtag=(...args)=>window.recordedEvents.push(args);});
    await page.locator('#code-editor').fill('# private code must never reach analytics');
    await page.locator('#run-samples').click();
    await page.waitForFunction(()=>document.querySelector('#run-samples').disabled===false);
    await page.locator('#submit-solution').click();
    await page.waitForFunction(()=>!document.querySelector('#success-panel').hidden);
    await page.locator('[data-next-practice]').first().evaluate(el=>el.addEventListener('click',event=>event.preventDefault()));
    await page.locator('[data-next-practice]').first().click();
    const calls=await page.evaluate(()=>window.recordedEvents);
    assert.deepEqual(calls.map(call=>call[1]),['practice_run','practice_results','practice_submit','practice_results','practice_pass','practice_next']);
    for(const call of calls) assert.deepEqual(call[2],{problem_id:'stable-softmax',content_language:language,transport_type:'beacon'});
    assert.ok(!JSON.stringify(calls).includes('private code'));
    await page.close();
    const failurePage=await browser.newPage();
    await failurePage.addInitScript(()=>{
      window.recordedEvents=[];
      window.gtag=(...args)=>window.recordedEvents.push(args);
      window.Worker=class {
        postMessage() { setTimeout(()=>this.onerror(new Error('private runtime details')),0); }
        terminate() {}
      };
    });
    await failurePage.route('**/*',route=>new URL(route.request().url()).origin===new URL(base).origin?route.continue():route.abort());
    await failurePage.goto(`${base}${prefix}problems/stable-softmax/`);
    await failurePage.evaluate(()=>{window.gtag=(...args)=>window.recordedEvents.push(args);});
    await failurePage.locator('#run-samples').click();
    assert.match(await failurePage.locator('#run-note').innerText(), /Replace pass|先把 pass/);
    assert.deepEqual(await failurePage.evaluate(()=>window.recordedEvents),[]);
    await failurePage.locator('#code-editor').fill('# attempt');
    await failurePage.locator('#run-samples').click();
    await failurePage.waitForFunction(()=>document.querySelector('#run-samples').disabled===false);
    const failureCalls=await failurePage.evaluate(()=>window.recordedEvents);
    assert.deepEqual(failureCalls.map(call=>call[1]),['practice_run','practice_runtime_failure']);
    assert.ok(!JSON.stringify(failureCalls).includes('private runtime details'));
    await failurePage.close();
  }
  console.log('PASS bilingual workbench event flow, no code or test payload, and next-link interaction');
} finally { if(browser) await browser.close(); if(server) server.kill(); }
