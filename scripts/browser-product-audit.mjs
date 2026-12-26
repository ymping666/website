import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {siteBase} from './config.mjs';
import {concepts} from '../src/concepts.mjs';
import {problems} from '../src/problems.mjs';
import {PREFIX,localDay,recordPractice} from '../src/progress.mjs';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const server=process.env.TEST_URL?null:spawn(process.execPath,['scripts/serve.mjs'],{env:{...process.env,PORT:'0'},stdio:['ignore','pipe','inherit']});
let browser;
try {
  const base=process.env.TEST_URL || 'http://127.0.0.1:'+String((await once(server.stdout,'data'))[0]).match(/localhost:(\d+)/)[1]+siteBase();
  browser=await chromium.launch({headless:true,...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{})});
  for (const prefix of ['', 'zh/']) {
    // Keep the catalog pending so the first paint is observable even on fast machines.
    const probe=await browser.newPage({reducedMotion:'reduce'});
    await probe.route('**/*',route=>new URL(route.request().url()).origin===new URL(base).origin?route.continue():route.abort());
    await probe.goto(base+prefix+'progress/');
    await probe.locator('#activity-calendar li').first().waitFor();
    assert.equal(await probe.locator('#solved-total').innerText(),'0');
    const id='stable-softmax';
    await probe.evaluate(({key,id,journey})=>{
      localStorage.setItem(key+'completed',JSON.stringify({[id]:true}));
      localStorage.setItem(key+'journey',JSON.stringify(journey));
    },{key:PREFIX,id,journey:recordPractice(null,{id,day:localDay(),accepted:true})});
    for (const width of [1366,410]) {
      await probe.setViewportSize({width,height:850});
      for (const path of ['progress/','problems/linear-dynamics-rollout/','problems/diffusion-forward-sampling/?concept=generative-models','problems/stable-softmax/?set=attention-from-scratch']) {
        let release;
        const pending=new Promise(resolve=>{release=resolve;});
        await probe.route('**/assets/catalog*.json',async route=>{await pending;await route.continue();},{times:1});
        await probe.goto(base+prefix+path);
        if(path==='progress/'){
          assert.deepEqual(await probe.locator('.progress-stats strong').allTextContents(),['—','—','—','—']);
          assert.match(await probe.locator('#today-status').innerText(),prefix?/正在加载/:/Loading/);
          release();
          await probe.locator('#activity-calendar .active-day').waitFor();
          assert.deepEqual(await probe.locator('.progress-stats strong').allTextContents(),['1','1','1','1/7']);
        }else{
          const positions=()=>probe.locator('#problem-description,#run-samples,#code-editor').evaluateAll(nodes=>nodes.map(el=>el.getBoundingClientRect().top));
          await probe.locator('#run-samples:enabled').waitFor();
          const start=await positions();
          release();
          await probe.locator('#practice-route summary').waitFor();
          assert.deepEqual(await positions(),start,path+' moved after catalog load');
        }
      }
    }
    await probe.close();
    const page=await browser.newPage();
    await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(base).origin?route.continue():route.abort());
    const exercises = [
      ['', 1], ['cnn-max-pooling', 1], ['cnn-zero-padded-convolution', 0],
      ['flow-conditional-velocity', 0], ['stable-softmax', 1], ['agent-exponential-backoff', 1]
    ];
    for (const [width,height] of [[390,844],[1280,850]]) {
      await page.setViewportSize({width,height});
      for (const [id,answer] of exercises) {
        await page.goto(base+prefix+(id?'editorials/'+id+'/':''));
        await page.evaluate(()=>{window.calls=[];window.gtag=(...args)=>window.calls.push(args);});
        const options=page.locator('.check-options button'), explanation=page.locator('[data-explanation]');
        assert.equal(await explanation.isVisible(),false);
        await options.nth(1-answer).click();
        assert.match(await explanation.innerText(),prefix?/再看一下/:/Not quite/);
        await page.locator('[data-check-reset]').click();
        assert.equal(await explanation.isVisible(),false);
        assert.equal(await page.locator('.check-options [aria-pressed=true]').count(),0);
        await options.nth(answer).press('Enter');
        assert.match(await explanation.innerText(),prefix?/答对了/:/Correct/);
        assert.deepEqual(await page.evaluate(()=>window.calls),[['event','quick_check_answer',{
          exercise_id:id||'load-balancer-review',entry_point:id?'editorial_check':'home_check',
          content_language:prefix?'zh':'en',transport_type:'beacon'
        }]]);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),prefix+id+' overflow '+width);
        if(process.env.CHECK_IMAGES) await page.screenshot({path:process.env.CHECK_IMAGES+'/'+(prefix?'zh':'en')+'-'+(id||'home')+'-'+width+'.png'});
        if (!id) {
          await page.locator('[data-practice-entry="home_quick_review"]').click();
          await page.locator('#next-review[open] input').first().waitFor();
          assert.ok(page.url().endsWith(prefix+'labs/load-balancer-review/#next-review'));
          await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text;}}}));
          await page.locator('#copy-review').click();
          assert.equal(await page.evaluate(()=>window.copied),base+prefix+'labs/load-balancer-review/#quick-review');
          await page.locator('[data-pane="0"]').click();
          await page.locator('[data-go="1"]').click();
          await page.waitForFunction(()=>Math.abs(document.querySelector('#practice-steps').getBoundingClientRect().top)<2);
          assert.ok((await page.locator('#scenario-code').boundingBox()).y<height/2);
        }
      }
    }
    await page.addInitScript(()=>{
      window.Worker=class {
        postMessage(job){
          this.onmessage({data:{type:'loading',requestId:job.requestId}});
          window.completeRun=(passes)=>this.onmessage({data:{type:'results',requestId:job.requestId,results:job.tests.map((_,i)=>({pass:i<passes}))}});
        }
        terminate(){}
      };
    });
    for(const [width,height,minimum] of [[390,844,3],[320,568,1]]){
      await page.setViewportSize({width,height});
      await page.goto(base+prefix+'problems/');
      const completeRows=await page.locator('.catalog-row').evaluateAll(rows=>rows.filter(row=>row.getBoundingClientRect().bottom<=innerHeight).length);
      assert.ok(completeRows>=minimum,`${prefix}${width}: ${completeRows} complete rows`);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      assert.equal(await page.locator('.catalog-guides details').getAttribute('open'),null);
    }
    await page.locator('#query').fill('#3');
    await page.locator('#level-filter').selectOption('Easy');
    await page.locator('.language-switch a:not([aria-current])').click();
    await page.waitForFunction(()=>document.querySelector('#query').value==='#3');
    assert.equal(await page.locator('#query').inputValue(),'#3');
    assert.equal(await page.locator('#level-filter').inputValue(),'Easy');
    await page.locator('#query').fill('should_stop');
    assert.match(await page.locator('.catalog-row:visible').getAttribute('href'),/agent-retry-guard/);
    await page.locator('#level-filter').selectOption('all');
    await page.locator('#query').fill('retry_delays');
    assert.match(await page.locator('.catalog-row:visible').getAttribute('href'),/agent-exponential-backoff/);
    const chapter=concepts.find(c=>c.slug==='rope-rotary-position');
    await page.goto(base+prefix+'concepts/'+chapter.slug+'/');
    const primary=page.locator('[data-chapter-practice]');
    assert.match(await primary.getAttribute('href'),new RegExp(chapter.ids[0]));
    await page.evaluate(({key,ids})=>{localStorage.setItem(key,JSON.stringify(Object.fromEntries(ids.map(id=>[id,true]))));window.dispatchEvent(new Event('storage'));},{key:PREFIX+'completed',ids:chapter.ids});
    await page.waitForFunction(()=>/Review this chapter|复习本章/.test(document.querySelector('[data-chapter-practice]').textContent));
    const secondary=page.locator('[data-secondary-course]');
    assert.match(await secondary.getAttribute('href'),/concept=transformer/);
    await page.evaluate(key=>localStorage.removeItem(key),PREFIX+'completed');

    const problem=problems.find(p=>p.id==='foundation-matmul');
    await page.setViewportSize({width:1366,height:768});
    await page.goto(base+prefix+'problems/foundation-matmul/?set=attention-from-scratch');
    const submit=page.locator('#submit-solution'), editor=page.locator('#code-editor'), version=page.locator('#result-version');
    assert.ok((await submit.boundingBox()).y < 768);
    await editor.fill(problem.solution);
    await editor.press('Escape'); await editor.press('Tab');
    assert.equal(await editor.evaluate(el=>el===document.activeElement),false);
    assert.equal(await editor.inputValue(),problem.solution);
    await editor.focus(); await editor.press('Escape'); await editor.press('Shift+Tab');
    assert.equal(await editor.evaluate(el=>el===document.activeElement),false);
    await editor.focus(); await editor.press('Control+End'); await editor.press('Tab');
    assert.equal(await editor.inputValue(),problem.solution+'    ');
    await editor.fill(problem.solution);
    await page.goto(base+prefix+'progress/');
    await page.waitForFunction(()=>document.querySelector('#resume-practice').href.includes('foundation-matmul'));
    assert.match(await page.locator('#resume-practice').getAttribute('href'),/set=attention-from-scratch/);
    assert.equal(await page.locator('#practice-streak').innerText(),'0');
    await page.locator('#resume-practice').click();
    await page.waitForURL(base+prefix+'problems/foundation-matmul/?set=attention-from-scratch');
    await page.waitForFunction(code=>document.querySelector('#code-editor').value===code,problem.solution);
    await submit.click();
    const wrong=problem.starter.split('\n')[0]+'\n    return 0';
    await editor.fill(wrong);
    await version.waitFor();
    assert.match(await version.innerText(),/Testing the previous version|正在测试上一版/);
    await page.evaluate(total=>window.completeRun(total),problem.tests.length);
    assert.match(await version.innerText(),/Previous version passed|上一版已通过/);
    assert.equal(await page.locator('#success-panel').isVisible(),false);
    assert.equal(await page.locator('.case-detail.good:visible').count(),0);
    await submit.click(); await page.evaluate(()=>window.completeRun(1));
    assert.equal(await version.isVisible(),false);
    assert.equal(await page.locator('.case-detail.bad:visible').count(),problem.tests.length-1);
    await editor.fill(problem.solution);
    await submit.click(); await page.evaluate(total=>window.completeRun(total),problem.tests.length);
    await page.locator('#success-panel').waitFor();
    page.once('dialog',dialog=>dialog.accept());
    await page.locator('#reset-code').click();
    assert.match(await version.innerText(),/Previous version passed|上一版已通过/);
    assert.equal(await page.evaluate(key=>JSON.parse(localStorage.getItem(key))['foundation-matmul'],PREFIX+'completed'),true);

    await page.setViewportSize({width:390,height:844});
    const quizPath='problems/attention-key-padding-mask/';
    await page.goto(base+prefix+quizPath);
    await page.evaluate(key=>localStorage.setItem(key,JSON.stringify('padding_quiz')),PREFIX+'padding-trial-group');
    await page.goto(base+prefix+quizPath+'?challenge=padding-mask');
    const quiz=page.locator('#padding-quiz');
    await quiz.waitFor();
    await quiz.locator('input[value="2"]').check();
    await quiz.locator('button').click();
    assert.match(await quiz.innerText(),/66\.52%/);
    assert.match(await quiz.innerText(),/73\.11%/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.match(await page.locator('[data-trial-next]').getAttribute('href'),/attention-causal-mask/);
    await page.evaluate(key=>localStorage.setItem(key,JSON.stringify('padding_direct')),PREFIX+'padding-trial-group');
    await page.reload();
    assert.equal(await quiz.isVisible(),false);
    await page.close();
  }
  console.log('PASS bilingual catalog, chapter navigation, snapshot results, keyboard exit, saved draft, and both trial arms');
} finally {
  if(browser) await browser.close();
  if(server) server.kill();
}
