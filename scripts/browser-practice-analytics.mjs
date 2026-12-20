import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {siteBase} from './config.mjs';
import {problems} from '../src/problems.mjs';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');

const base=process.env.TEST_URL || `http://127.0.0.1:${process.env.PORT || 4173}${siteBase()}`;
const server=process.env.TEST_URL ? null : spawn(process.execPath,['scripts/serve.mjs'],{env:process.env,stdio:['ignore','pipe','inherit']});
let browser;
try {
  if(server) await new Promise((resolve,reject)=>{server.stdout.once('data',resolve);server.once('error',reject);server.once('exit',code=>reject(Error(`server exited ${code}`)));});
  browser=await chromium.launch({headless:true,
    ...(process.env.TEST_PROXY ? {proxy:{server:process.env.TEST_PROXY,bypass:'127.0.0.1,localhost'}}:{}),
    ...(process.env.BROWSER_EXECUTABLE ? {executablePath:process.env.BROWSER_EXECUTABLE} : {})});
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
    assert.equal(failureCalls[1][2].failure_stage,'worker_error');
    assert.ok(!JSON.stringify(failureCalls).includes('private runtime details'));
    const retry=failurePage.locator('#retry-runtime');
    assert.equal(await retry.innerText(),prefix?'重跑样例':'Retry samples');
    await failurePage.evaluate(()=>{
      window.Worker=class {
        postMessage({requestId,mode,code,tests}) {
          window.retried={mode,code};
          this.onmessage({data:{type:'results',requestId,results:tests.map(()=>({pass:true}))}});
        }
        terminate(){}
      };
    });
    await failurePage.locator('#code-editor').fill('# new draft');
    await retry.click();
    assert.deepEqual(await failurePage.evaluate(()=>window.retried),{mode:'samples',code:'# new draft'});
    assert.equal(await retry.isVisible(),false);
    assert.deepEqual(await failurePage.evaluate(()=>window.recordedEvents.slice(2).map(e=>e[1])),['practice_runtime_retry','practice_run','practice_results']);
    await failurePage.reload();
    await failurePage.evaluate(()=>{
      window.gtag=(...args)=>window.recordedEvents.push(args);
      window.Worker=class {
        constructor(){if(window.blockStart)throw Error('private details');}
        postMessage({requestId,mode,call}){
          if(mode==='custom'){
            window.customRetry=call;
            this.onmessage({data:{type:'custom-result',requestId,result:{pass:true,value:'[0.5,0.5]'}}});
          }
        }
        terminate(){}
      };
      const schedule=window.setTimeout.bind(window);
      window.setTimeout=(cb,delay,...args)=>schedule(cb,delay===90000?0:delay,...args);
    });
    await failurePage.locator('#submit-solution').click();
    await retry.waitFor();
    assert.equal(await failurePage.evaluate(()=>window.recordedEvents.at(-1)[2].failure_stage),'load_timeout');
    await failurePage.evaluate(()=>{window.blockStart=true;});
    await retry.click();
    assert.equal(await failurePage.evaluate(()=>window.recordedEvents.at(-1)[2].failure_stage),'worker_start');
    await failurePage.locator('.custom-experiment summary').click();
    await failurePage.locator('#run-custom').click();
    assert.equal(await retry.innerText(),prefix?'重跑自定义输入':'Retry custom input');
    await failurePage.evaluate(()=>{window.blockStart=false;});
    await failurePage.locator('#custom-call').fill('stable_softmax([1,1],1)');
    await retry.click();
    assert.equal(await failurePage.evaluate(()=>window.customRetry),'stable_softmax([1,1],1)');
    assert.equal(await retry.isVisible(),false);
    assert.deepEqual(await failurePage.evaluate(()=>window.recordedEvents.map(e=>e[1])),[
      'practice_submit','practice_runtime_failure','practice_runtime_retry','practice_submit','practice_runtime_failure'
    ]);
    await failurePage.close();
    // Force a real Worker import failure without letting the test reach GA4.
    const offline=await browser.newPage({viewport:{width:390,height:844}});
    let connected=false;
    await offline.route('**/*',route=>{
      const url=new URL(route.request().url());
      const allowed=url.origin===new URL(base).origin ||
        (connected && url.origin==='https://cdn.jsdelivr.net' && url.pathname.startsWith('/pyodide/'));
      return allowed?route.continue():route.abort();
    });
    await offline.goto(base+prefix+'problems/stable-softmax/');
    await offline.evaluate(()=>{window.calls=[];window.gtag=(...args)=>window.calls.push(args);});
    const solution=problems.find(p=>p.id==='stable-softmax').solution;
    await offline.locator('#code-editor').fill(solution);
    await offline.locator('#submit-solution').click();
    const resubmit=offline.locator('#retry-runtime');
    await resubmit.waitFor({timeout:15000});
    assert.equal(await resubmit.innerText(),prefix?'重新提交':'Retry submission');
    assert.equal(await offline.evaluate(()=>window.calls.at(-1)[2].failure_stage),'python_load');
    assert.equal(await offline.locator('#code-editor').inputValue(),solution);
    assert.ok(await offline.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    if(process.env.TEST_PYTHON_RETRY==='1'){
      connected=true;
      await resubmit.click();
      await offline.waitForFunction(()=>!document.querySelector('#submit-solution').disabled,null,{timeout:115000});
      assert.match(await offline.locator('#status').innerText(),/5\/5/,await offline.locator('#run-note').innerText());
      assert.equal(await resubmit.isVisible(),false);
      console.log('PASS',language,'real Pyodide recovery on retry');
    }
    await offline.close();
  }
  console.log('PASS bilingual workbench event flow, no code or test payload, and next-link interaction');
} finally { if(browser) await browser.close(); if(server) server.kill(); }
