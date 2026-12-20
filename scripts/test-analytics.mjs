import assert from 'node:assert/strict';
import {readdir, readFile} from 'node:fs/promises';
import {join} from 'node:path';
import vm from 'node:vm';
import {measurementId, siteAnalytics} from './analytics.mjs';
import {siteRoot, siteBase} from './config.mjs';
import {trackPractice,trackLab,trackPaddingLanding} from '../src/practice-analytics.mjs';

const production = {origin:'https://tensordrill.com', base:'/', branch:'main'};
const tag = siteAnalytics(production);
assert.ok(tag.includes(`https://www.googletagmanager.com/gtag/js?id=${measurementId}`));
for (const origin of ['', 'http://localhost:4195', 'https://ymping666.github.io', 'https://preview.pages.dev', 'https://tensordrill.com.example.org']) {
  assert.equal(siteAnalytics({...production, origin}), '');
}
assert.equal(siteAnalytics({...production, base:'/website/'}), '');
assert.equal(siteAnalytics({...production, branch:'preview'}), '');
const context = vm.createContext({});
vm.runInContext(`window = this; ${tag.match(/<script>([\s\S]*?)<\/script>/)[1]}`, context);
assert.equal(context.dataLayer.length, 2);
assert.equal(context.dataLayer[0][0], 'js');
assert.equal(context.dataLayer[1][0], 'config');
assert.equal(context.dataLayer[1][1], measurementId);

const calls=[];
const target={gtag:(...args)=>calls.push(args)};
for(const name of ['practice_run','practice_submit','practice_pass','practice_next','practice_results','practice_runtime_failure','practice_execution_timeout']) trackPractice(target,name,'stable-softmax','zh-CN');
assert.deepEqual(calls.map(call=>call[1]),['practice_run','practice_submit','practice_pass','practice_next','practice_results','practice_runtime_failure','practice_execution_timeout']);
assert.deepEqual(calls[0][2],{problem_id:'stable-softmax',content_language:'zh',transport_type:'beacon'});
trackPractice(target,'practice_pass','user input with spaces','en');
trackPractice(target,'unknown','stable-softmax','en');
assert.equal(calls.length,7);
trackPaddingLanding(target,'zh-CN','padding_quiz');
trackPaddingLanding(target,'en','private input');
trackPractice(target,'practice_results','attention-key-padding-mask','zh-CN','padding_quiz');
trackPractice(target,'practice_results','attention-key-padding-mask','en','private input');
assert.deepEqual(calls[7],['event','practice_entry',{
  entry_point:'padding_mask_trial',exercise_id:'attention-key-padding-mask',content_language:'zh',
  experiment_group:'padding_quiz',transport_type:'beacon'
}]);
assert.equal(calls[8][2].experiment_group,'padding_quiz');
assert.equal(calls[9][2].experiment_group,undefined);
assert.equal(calls.length,10);
for (const stage of ['worker_start','worker_error','python_load','load_timeout','runtime']) {
  trackPractice(target,'practice_runtime_failure','stable-softmax','en',null,stage);
  assert.equal(calls.at(-1)[2].failure_stage,stage);
}
trackPractice(target,'practice_runtime_failure','stable-softmax','en',null,'raw exception details');
assert.ok(!('failure_stage' in calls.at(-1)[2]));
trackPractice(target,'practice_runtime_retry','stable-softmax','en',null,'runtime');
assert.equal(calls.at(-1)[1],'practice_runtime_retry');
assert.ok(!('failure_stage' in calls.at(-1)[2]));
const labCalls=[];
const labTarget={gtag:(...args)=>labCalls.push(args)};
for(const name of ['lab_run','lab_results','lab_pass','lab_runtime_failure','lab_load_timeout','lab_execution_timeout','lab_stop'])trackLab(labTarget,name,'maze-debugging','zh-CN','regression');
assert.equal(labCalls.length,7);
assert.deepEqual(labCalls[0][2],{lab_id:'maze-debugging',content_language:'zh',run_mode:'regression',transport_type:'beacon'});
trackLab(labTarget,'lab_run','private user text','en','experiment');
trackLab(labTarget,'lab_run','maze-debugging','en','private user text');
trackLab(labTarget,'unknown','maze-debugging','en','experiment');
assert.equal(labCalls.length,7);
assert.doesNotThrow(()=>trackLab({},'lab_run','maze-debugging','en','experiment'));
assert.doesNotThrow(()=>trackLab({gtag(){throw Error('blocked');}},'lab_run','maze-debugging','en','experiment'));
assert.doesNotThrow(()=>trackPractice({},'practice_run','stable-softmax','en'));
assert.doesNotThrow(()=>trackPractice({gtag(){throw Error('blocked')}},'practice_run','stable-softmax','en'));
assert.ok((await readFile(join(siteRoot,'assets/practice-analytics.mjs'),'utf8')).includes('trackPractice'));

const expected = siteAnalytics();
let count=0;
async function walk(directory) {
  for (const entry of await readdir(directory,{withFileTypes:true})) {
    const path=join(directory,entry.name);
    if (entry.isDirectory()) await walk(path);
    else if (entry.name.endsWith('.html')) {
      const html=await readFile(path,'utf8');
      const head=html.match(/<head>([\s\S]*?)<\/head>/)?.[1];
      const loaders=html.match(/<script\b[^>]*src="https:\/\/www\.googletagmanager\.com\/gtag\/js[^>]*><\/script>/g)||[];
      assert.equal(loaders.length, expected ? 1 : 0,path);
      if(expected) {
        assert.ok(head.startsWith(expected),path+': tag immediately after head');
        assert.equal((html.match(/gtag\('config', 'G-PRJS97CCNN'\)/g)||[]).length,1,path);
      } else assert.ok(!html.includes(measurementId),path+': preview has no production ID');
      count++;
    }
  }
}
await walk(siteRoot);
for(const locale of ['', 'zh/']) {
  const html=await readFile(join(siteRoot,locale,'privacy/index.html'),'utf8');
  assert.ok(html.includes('Google Analytics 4'));
  assert.ok(html.includes('_ga'));
  assert.ok(html.includes('https://tools.google.com/dlpage/gaoptout'));
  assert.ok(html.includes(locale ? '题目编号和页面语言' : 'exercise ID and page language'));
}
assert.ok(count>0);
console.log(`PASS GA4 production-only configuration, queue, bilingual disclosure and ${count} HTML heads (base ${siteBase()})`);
