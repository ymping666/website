import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {siteBase} from './config.mjs';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const server=process.env.TEST_URL?null:spawn(process.execPath,['scripts/serve.mjs'],{env:{...process.env,PORT:'0'},stdio:['ignore','pipe','inherit']});
let browser;
try {
  const origin=server?await new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.once('exit',code=>reject(Error('Preview exited '+code)));
    server.stdout.once('data',chunk=>resolve('http://127.0.0.1:'+String(chunk).match(/localhost:(\d+)/)[1]+siteBase()));
  }):process.env.TEST_URL;
  browser=await chromium.launch({headless:true,...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{})});
  for(const prefix of ['','zh/']){
    const page=await browser.newPage();
    // Use the real pages and handlers with controlled worker replies and timers.
    await page.addInitScript(()=>{
      window.recordedEvents=[];
      window.gtag=(...args)=>window.recordedEvents.push(args);
      window.labBehavior='success';
      const schedule=window.setTimeout.bind(window);
      window.setTimeout=(callback,delay,...args)=>{
        if(delay===90000||delay===15000)window.expireLab=callback;
        return schedule(callback,delay,...args);
      };
      window.Worker=class {
        constructor(){if(window.labBehavior==='constructor')throw Error('private constructor error');}
        postMessage({requestId,tests}){
          if(window.labBehavior==='post')throw Error('private send error');
          if(window.labBehavior==='load')return;
          if(window.labBehavior==='execution'){this.onmessage({data:{type:'running',requestId}});return;}
          if(window.labBehavior==='failure'){schedule(()=>this.onerror(Error('private worker error')),0);return;}
          const observation=location.pathname.endsWith('/load-balancer-review/')
            ? {different:true,actual:[0,-1],expected:[0,0]}
            : {different:true,actual:-1,expected:2};
          const review={different:true,actual:{status:'error'},expected:{status:'ok'}};
          const results=tests.map(test=>({
            name:test.name,pass:window.labBehavior!=='failed-test',
            stdout:'TD_SCENARIO_RESULT='+JSON.stringify(observation)+'\nTD_REVIEW_RESULT='+JSON.stringify(review)
          }));
          schedule(()=>{
            this.onmessage({data:{type:'results',requestId,results}});
            this.onmessage({data:{type:'results',requestId,results}});
          },0);
        }
        terminate(){}
      };
    });
    await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(origin).origin?route.continue():route.abort());
    for(const [path,selector,entry,id] of [
      ['', '[data-practice-entry="home_starter"]','home_starter','stable-softmax'],
      ['', '[data-practice-entry="home_labs"]','home_labs','labs'],
      ['editorials/cnn-max-pooling/','.button-row a[href*="/problems/cnn-max-pooling/"]','editorial','cnn-max-pooling'],
      ['practice-sets/agent-execution-reliability/','.practice-step a','practice_set','tool-call-parser'],
      ['tracks/agent-engineering/','.button-row a','topic','tool-call-parser'],
      ['concepts/attention-padding-masks/','[data-chapter-practice]','concept','attention-causal-mask'],
      ['labs/','[data-practice-entry="labs_starter"]','labs_starter','maze-debugging'],
      ['labs/','[data-practice-entry="labs_catalog"]','labs_catalog','maze-debugging'],
      ['labs/','[data-practice-entry="labs_quick_review"]','labs_quick_review','load-balancer-review'],
      ['problems/','[data-practice-entry="problem_catalog_review"]','problem_catalog_review','load-balancer-review'],
      ['problems/agent-retry-guard/','[data-practice-entry="agent_problem_review"]','agent_problem_review','load-balancer-review']
    ]){
      await page.goto(origin+prefix+path);
      await page.evaluate(()=>{window.gtag=(...args)=>window.recordedEvents.push(args);});
      await page.locator(selector).first().evaluate(link=>link.addEventListener('click',event=>event.preventDefault()));
      await page.locator(selector).first().click();
      assert.deepEqual(await page.evaluate(()=>window.recordedEvents),[['event','practice_entry',{
        entry_point:entry,exercise_id:id,content_language:prefix?'zh':'en',transport_type:'beacon'
      }]]);
    }
    await page.goto(origin+prefix+'labs/load-balancer-review/#quick-review');
    await page.evaluate(()=>{window.gtag=(...args)=>window.recordedEvents.push(args);});
    const quick=page.locator('[data-quick-case="equal"]');
    const draftBefore=await page.evaluate(()=>localStorage.getItem('tensordrill:comprehension-lab:balancer-v1'));
    await quick.locator('[type="submit"]').click();
    assert.deepEqual(await page.evaluate(()=>window.recordedEvents),[]);
    await quick.locator('input[value="-1"]').check();
    await quick.locator('[type="submit"]').click();
    await page.waitForFunction(()=>window.recordedEvents.length===3);
    assert.match(await quick.locator('[data-quick-result]').innerText(),/\[0,-1\].*\[0,0\]/);
    await quick.locator('[type="submit"]').click();
    await page.waitForFunction(()=>window.recordedEvents.length===5);
    const quickCalls=await page.evaluate(()=>window.recordedEvents);
    assert.deepEqual(quickCalls.map(call=>call[1]),['lab_run','lab_counterexample','lab_results','lab_run','lab_results']);
    assert.ok(quickCalls.every(call=>call[2].run_mode==='quick_review'));
    assert.equal(await page.evaluate(()=>localStorage.getItem('tensordrill:comprehension-lab:balancer-v1')),draftBefore);
    for(const [path,id,stage,run,regression] of [
      ['labs/maze-debugging/','maze-debugging','[data-pane="1"]','#run-experiment','#run-all'],
      ['review/','tool-reply-review','[data-step="2"]','#compare','#run-regression']
    ]){
      for(const [behavior,expected] of [
        ['success','lab_results'],['failed-test','lab_results'],['failure','lab_runtime_failure'],
        ['constructor','lab_runtime_failure'],['post','lab_runtime_failure'],
        ['load','lab_load_timeout'],['execution','lab_execution_timeout'],['stop','lab_stop']
      ]){
        await page.goto(origin+prefix+path);
      await page.evaluate(()=>{window.gtag=(...args)=>window.recordedEvents.push(args);});
        if(id==='tool-reply-review')await page.locator('[data-step="1"]').click();
        await page.evaluate(value=>{window.labBehavior=value;},behavior==='stop'?'load':behavior);
        await page.locator(run).click();
        if(behavior==='load'||behavior==='execution')await page.evaluate(()=>window.expireLab());
        if(behavior==='stop')await page.locator('#stop').click();
        await page.waitForFunction(()=>window.recordedEvents.length===2);
        const calls=await page.evaluate(()=>window.recordedEvents);
        assert.deepEqual(calls.map(call=>call[1]),['lab_run',expected]);
        for(const call of calls)assert.deepEqual(call[2],{lab_id:id,content_language:prefix?'zh':'en',run_mode:'experiment',transport_type:'beacon'});
        assert.ok(!JSON.stringify(calls).includes('private'));
        assert.equal(await page.locator(run).isDisabled(),false);
        await page.evaluate(()=>{window.labBehavior='success';window.recordedEvents=[];});
        await page.locator(run).click();
        await page.waitForFunction(()=>window.recordedEvents.length===2);
        assert.deepEqual(await page.evaluate(()=>window.recordedEvents.map(call=>call[1])),['lab_run','lab_results']);
      }
      await page.locator(stage).click();
      await page.evaluate(()=>{window.recordedEvents=[];});
      await page.locator(regression).click();
      await page.waitForFunction(()=>window.recordedEvents.length===3);
      const calls=await page.evaluate(()=>window.recordedEvents);
      assert.deepEqual(calls.map(call=>call[1]),['lab_run','lab_results','lab_pass']);
      assert.ok(calls.every(call=>call[2].run_mode==='regression'));
      await page.evaluate(()=>{window.labBehavior='failed-test';window.recordedEvents=[];});
      await page.locator(regression).click();
      await page.waitForFunction(()=>window.recordedEvents.length===2);
      assert.deepEqual(await page.evaluate(()=>window.recordedEvents.map(call=>call[1])),['lab_run','lab_results']);
      await page.evaluate(()=>{window.labBehavior='success';window.recordedEvents=[];});
      if(id==='tool-reply-review')await page.locator('[data-step="1"]').click();
      await page.locator(id==='tool-reply-review'?'#run-samples':'[data-phase="0"]').click();
      await page.waitForFunction(()=>window.recordedEvents.length===2);
      const partialCalls=await page.evaluate(()=>window.recordedEvents);
      assert.deepEqual(partialCalls.map(call=>call[1]),['lab_run','lab_results']);
      assert.ok(partialCalls.every(call=>call[2].run_mode===(id==='tool-reply-review'?'samples':'group')));
      console.log('PASS',prefix||'en',id,'entry, result, full pass, failures, timeouts, stop, duplicate replies and retry');
    }
    await page.close();
  }
} finally {if(browser)await browser.close();if(server)server.kill();}
