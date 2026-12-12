import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { siteRoot } from './config.mjs';
import {decodeHtml} from './localize.mjs';
import {practiceItems} from '../src/labs/practice-catalog.mjs';
import { problems } from '../src/problems.mjs';
import { concepts } from '../src/concepts.mjs';
import { practiceSets } from '../src/practice-sets.mjs';
import { practiceCollections } from '../src/practice-collections.mjs';
import { searchSite, searchQuery, matchesSearch, normalizeSearch } from '../src/site-search.mjs';

const entries = JSON.parse(await readFile(join(siteRoot, 'assets/search-index.json'), 'utf8'));
assert.equal(entries.length, problems.length * 2 + concepts.length + practiceSets.length + practiceCollections.length + practiceItems.length + new Set(problems.map(problem => problem.track)).size);
assert.equal(new Set(entries.map(entry => entry.path)).size, entries.length);
for (const entry of entries) {
  assert.ok(entry.title.en && /\p{Script=Han}/u.test(entry.title.zh), entry.path + ' bilingual title');
  for (const prefix of ['', 'zh/']) await stat(join(siteRoot, prefix + entry.path.slice(1), 'index.html'));
}
const paths = (query, type) => searchSite(entries, query, type).map(entry => entry.path);
assert.equal(paths('Implement Scaled Dot-Product Attention')[0], '/problems/attention-scaled-dot-product/');
assert.ok(paths('注意力').includes('/problems/attention-scaled-dot-product/'));
assert.ok(paths('矩阵乘法').includes('/problems/foundation-matmul/'));
assert.ok(paths('扩散').includes('/editorials/diffusion-forward-sampling/'));
assert.ok(paths('ReAct').includes('/concepts/agent-control/'));
assert.deepEqual(paths('  FLOW-MATCHING  '), paths('flow matching'));
assert.deepEqual(paths('ＲｏＰＥ'), paths('rope'));
assert.equal(paths('attention mask')[0], '/problems/attention-causal-mask/');
assert.equal(paths('1')[0], '/problems/stable-softmax/');
assert.equal(paths('#1', 'editorial')[0], '/editorials/stable-softmax/');
assert.equal(paths('load balancer','lab')[0],'/labs/load-balancer-review/');
assert.equal(paths('负载均衡','lab')[0],'/labs/load-balancer-review/');
for (const prefix of ['', 'zh']) {
  const page = await readFile(join(siteRoot,prefix,'problems','index.html'),'utf8');
  const rows = [...page.matchAll(/data-number="(\d+)" data-title="([^"]+)"/g)]
    .map(([,number,terms])=>[Number(number),normalizeSearch(decodeHtml(terms))]);
  assert.equal(rows.length,problems.length);
  for (const problem of problems) {
    const identifier=problem.signature.split('(')[0].trim();
    const expected='/problems/'+problem.id+'/';
    for (const query of ['#'+problem.number,identifier]) {
      assert.ok(paths(query,'problem').includes(expected),query);
      assert.ok(rows.some(([number,terms])=>number===problem.number&&matchesSearch(searchQuery(query),number,terms)),query);
    }
  }
}
assert.match(paths('should_stop','problem')[0],/agent-retry-guard/);
assert.match(paths('retry_delays','problem')[0],/agent-exponential-backoff/);
for (const type of ['problem', 'editorial', 'concept', 'set', 'topic']) {
  const matches = searchSite(entries, 'Attention', type);
  assert.ok(matches.length);
  assert.ok(matches.every(entry => entry.type === type));
}
for (const query of ['', '   ', 'no-such-concept-zzzz', '<script>alert(1)</script>']) assert.deepEqual(paths(query), []);
console.log('PASS bilingual site search coverage, real links, title ranking, multiword matching, Unicode, type filters and empty queries');
