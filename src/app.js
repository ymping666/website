import { createStore, recordPractice, localDay } from './progress.mjs';
import { mountProgressUI } from './progress-ui.js';
import { initLanguage, confirmLocalized } from './i18n.js';
import { mountEditor } from './editor.js';
import { trackPractice, bindPracticeEntries, trackPaddingLanding, trackPrediction } from './practice-analytics.mjs';
import { searchQuery, matchesSearch, normalizeSearch } from './site-search.mjs';
bindPracticeEntries(document, window);
initLanguage();
const $ = selector => document.querySelector(selector);
const $$ = selector => Array.from(document.querySelectorAll(selector));
const check = $('[data-check]');
if (check) {
  const choices = check.querySelectorAll('[data-correct]');
  const explanation = $('[data-explanation]');
  const actions = $('[data-check-actions]');
  let answered = false;
  const select = choice => {
    for (const option of choices) option.setAttribute('aria-pressed', String(option === choice));
    explanation.hidden = actions.hidden = !choice;
    if (!choice) return;
    explanation.querySelector('strong').textContent = choice.dataset.correct === 'true' ? 'Correct.' : 'Not quite.';
    if (!answered) trackPrediction(window, check.dataset.check, document.documentElement.lang);
    answered = true;
  };
  for (const choice of choices) choice.addEventListener('click', () => select(choice));
  $('[data-check-reset]').addEventListener('click', () => {
    select(null);
    choices[0].focus();
  });
  check.hidden = false;
}
// Preserve v0.4/v0.5 user drafts and solved records after upgrades.
const store = createStore(() => localStorage, () => window.dispatchEvent(new Event('fc-progress-change')));
const initialSolved = store.get('completed', {});
const solved = initialSolved && typeof initialSolved === 'object' && !Array.isArray(initialSolved) ? initialSolved : {};
mountProgressUI(store).catch(() => {
  const route = $('#practice-route[aria-busy]');
  if (route) { route.removeAttribute('aria-busy'); route.querySelector('.route-position').textContent = document.documentElement.lang === 'zh-CN' ? '专题加载失败，请刷新重试。' : 'Unable to load the practice path. Reload to retry.'; }
  const dashboard = $('.progress-page');
  if (dashboard) {
    dashboard.dataset.progressState = 'error';
    $('#today-status').textContent = 'Unable to load progress. Reload to retry.';
    $('#calendar-range').textContent = '—';
  }
  const notice = $('#global-storage-notice');
  if (notice) { notice.hidden = false; notice.textContent = 'The progress dashboard could not load. Your saved drafts are still available; reload to retry.'; }
});
for (const element of $$('[data-solved]')) {
  if (solved[element.dataset.solved]) { element.textContent = '✓'; element.classList.add('done'); }
}
if ($('#catalog-list')) {
  const fields = Object.fromEntries([['q','#query'],['topic','#track-filter'],['level','#level-filter'],['progress','#progress-filter']].map(([key,selector])=>[key,$(selector)]));
  const rows = $$('#catalog-list .problem-row').map(row => ({row, terms: normalizeSearch(row.dataset.title), number: Number(row.dataset.number), id: row.querySelector('[data-solved]').dataset.solved}));
  const filter = () => {
    const query = searchQuery(fields.q.value);
    const track = fields.topic.value;
    const difficulty = fields.level.value;
    const progress = fields.progress.value;
    const completedNow = store.get('completed', {}) || {};
    let count = 0;
    for (const {row, terms, number, id} of rows) {
      const done = completedNow[id] === true;
      const visible = matchesSearch(query, number, terms) && (track === 'all' || row.dataset.track === track) && (difficulty === 'all' || row.dataset.level === difficulty) && (progress === 'all' || (progress === 'solved' ? done : !done));
      row.hidden = !visible;
      count += Number(visible);
    }
    $('#catalog-empty').hidden = count > 0;
    $('#catalog-count').textContent = String(count);
  };
  const syncFilters = () => {
    const url = new URL(location.href);
    for (const [key,field] of Object.entries(fields)) {
      const value = field.value.trim();
      if (value && value !== 'all') url.searchParams.set(key,value);
      else url.searchParams.delete(key);
    }
    if (url.href !== location.href) history.replaceState(history.state,'',url);
    for (const link of $$('[data-language]')) {
      const target = new URL(link.href);
      target.search = url.search;
      link.href = target.href;
    }
    filter();
  };
  const restoreFilters = () => {
    const params = new URLSearchParams(location.search);
    for (const [key,field] of Object.entries(fields)) {
      const value = params.get(key);
      field.value = field === fields.q ? (value || '').slice(0,200)
        : [...field.options].some(option=>option.value===value) ? value : 'all';
    }
    syncFilters();
  };
  for (const field of Object.values(fields)) field.addEventListener('input',event=>{if(!event.isComposing)syncFilters();});
  fields.q.addEventListener('compositionend',syncFilters);
  window.addEventListener('popstate',restoreFilters);
  restoreFilters();
}

if ($('#challenge-json')) {
  const problem = JSON.parse($('#challenge-json').textContent);
  const contextParams = new URLSearchParams(location.search);
  const paddingQuiz = $('#padding-quiz');
  const trial = paddingQuiz && contextParams.get('challenge') === 'padding-mask';
  let trialGroup;
  if (trial) {
    const previous = store.get('padding-trial-group',null);
    trialGroup = ['padding_direct','padding_quiz'].includes(previous) ? previous : Math.random() < .5 ? 'padding_direct' : 'padding_quiz';
    if (trialGroup !== previous) store.set('padding-trial-group',trialGroup);
    trackPaddingLanding(window,document.documentElement.lang,trialGroup);
    for (const languageLink of $$('[data-language]')) {
      const url = new URL(languageLink.href);
      url.searchParams.set('challenge','padding-mask');
      languageLink.href = url.href;
    }
  }
  if (paddingQuiz && (trialGroup === 'padding_quiz' || !trial && location.hash === '#padding-quiz')) {
    paddingQuiz.hidden = false;
    const form = paddingQuiz.querySelector('form');
    form.addEventListener('submit',event=>{
      event.preventDefault();
      const match = new FormData(form).get('prediction') === '2';
      const answer = paddingQuiz.querySelector('[data-padding-answer]');
      answer.hidden = false;
      paddingQuiz.querySelector('[data-padding-feedback]').textContent = match ? 'Correct. Padding gets about 67%.' : 'Padding gets about 67%.';
    });
  }
  if (trial) {
    $('[data-trial-next]').hidden = false;
    $('.success-actions [data-next-practice]').hidden = true;
  }
  const track = (name, stage) => trackPractice(window, name, problem.id, document.documentElement.lang, trialGroup, stage);
  for (const link of $$('[data-next-practice],[data-trial-next]')) link.addEventListener('click', () => track('practice_next'));
  const editor = $('#code-editor');
  const saved = $('#editor-save');
  const status = $('#status');
  const results = $('#test-results');
  const note = $('#run-note');
  const runSamples = $('#run-samples');
  const submit = $('#submit-solution');
  const stop = $('#stop-execution');
  const retry = $('#retry-runtime');
  let retryMode = null;
  const completed = $('#completion-indicator');
  const success = $('#success-panel');
  const metrics = $('#runtime-metrics');
  const runCustom = $('#run-custom');
  const customCall = $('#custom-call');
  const customResult = $('#custom-result');
  const sampleCount = Math.min(2, problem.tests.length);
  const draftPath = contextParams.has('set') || contextParams.has('concept')
    ? {set: contextParams.get('set'), concept: contextParams.get('concept')}
    : store.get('practice-context', {});
  const draftContext = {set: draftPath?.set || null, concept: draftPath?.concept || null};
  function rememberDraft(keep) {
    const recent = store.get('recent-drafts', []);
    const entries = Array.isArray(recent) ? recent : [];
    const first = entries[0];
    if (keep && first?.id === problem.id && first.set === draftContext.set && first.concept === draftContext.concept) return;
    if (!keep && !entries.some(entry => entry?.id === problem.id)) return;
    const others = entries.filter(entry => entry?.id !== problem.id);
    store.set('recent-drafts', keep ? [{id: problem.id, ...draftContext}, ...others] : others);
  }
  const resizeToolbar = () => {
    const keyboardOpen = document.activeElement === editor && window.visualViewport
      && window.visualViewport.height < window.innerHeight * .8;
    $('#editor-section').classList.toggle('keyboard-open',Boolean(keyboardOpen));
  };
  window.visualViewport?.addEventListener('resize',resizeToolbar);
  editor.addEventListener('focus',resizeToolbar);
  editor.addEventListener('blur',resizeToolbar);
  let worker = null;
  let loadingTimer = null;
  let executionTimer = null;
  let active = null;
  let lastTest = null;
  let lastExperiment = null;
  let sequence = 0;
  let hintIndex = 0;

  editor.value = store.get('draft:' + problem.id, problem.starter);
  const editorUI = mountEditor(editor);
  customCall.value = store.get('custom:' + problem.id, problem.customCall);
  customCall.addEventListener('input', () => store.set('custom:' + problem.id, customCall.value));
  const updateCompletion = () => {
    completed.hidden = !store.get('completed', {})?.[problem.id];
    if (!completed.hidden) completed.textContent = lastTest?.code !== undefined && lastTest.code !== editor.value
      ? '✓ Previous submission passed' : '✓ Solved locally';
  };
  function updateResultVersion() {
    const pending = active?.mode !== 'custom' ? active : null;
    const runningOldCode = pending && pending.code !== editor.value;
    const stale = !pending && lastTest && lastTest.code !== editor.value;
    const message = runningOldCode ? 'Testing the previous version · Current code not run'
      : stale ? lastTest.passed ? 'Previous version passed · Current code not run' : 'Previous results · Current code not run'
        : '';
    const version = $('#result-version');
    version.textContent = message;
    version.hidden = !message;
    results.hidden = Boolean(stale);
    status.hidden = Boolean(stale);
    if (lastTest) metrics.hidden = Boolean(stale || active);
    note.hidden = Boolean(stale);
    success.hidden = !lastTest?.accepted || Boolean(stale) || Boolean(active);
    if (lastExperiment && (lastExperiment.code !== editor.value || lastExperiment.call !== customCall.value)) {
      customResult.textContent = 'Inputs changed. Run the custom experiment again.';
    }
    updateCompletion();
  }
  updateCompletion();
  window.addEventListener('storage', updateCompletion);
  window.addEventListener('fc-progress-change', updateCompletion);
  editor.addEventListener('input', () => {
    const ok = store.set('draft:' + problem.id, editor.value);
    rememberDraft(editor.value !== problem.starter);
    saved.textContent = ok ? 'Draft saved on this browser' : 'Draft not saved · Download a backup';
    updateResultVersion();
  });
  customCall.addEventListener('input', updateResultVersion);
  editor.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      (event.shiftKey ? submit : runSamples).click();
    }
  });
  $('#reset-code').addEventListener('click', () => {
    if (editor.value !== problem.starter && !confirmLocalized('Restore the original starter code? Your current draft will be replaced.')) return;
    retry.hidden = true;
    retryMode = null;
    editor.value = problem.starter;
    editorUI.refresh();
    const ok = store.set('draft:' + problem.id, problem.starter);
    rememberDraft(false);
    saved.textContent = ok ? 'Starter restored and saved' : 'Starter restored · Not saved · Download a backup';
    updateResultVersion();
    editor.focus();
  });
  $('#reveal-hint').addEventListener('click', () => {
    const text = $('#hint-text');
    text.hidden = false;
    text.textContent = problem.hints[hintIndex];
    hintIndex++;
    $('#reveal-hint').disabled = hintIndex >= problem.hints.length;
    $('#reveal-hint').textContent = hintIndex < problem.hints.length ? `Show hint ${hintIndex + 1} / ${problem.hints.length}` : 'All hints shown';
  });

  function setBusy(isBusy) {
    runSamples.disabled = isBusy;
    submit.disabled = isBusy;
    runCustom.disabled = isBusy;
    stop.hidden = !isBusy;
  }
  function clearTimers() {
    clearTimeout(loadingTimer); clearTimeout(executionTimer);
    loadingTimer = null; executionTimer = null;
  }
  function terminate() {
    if (worker) { worker.terminate(); worker = null; }
    clearTimers();
  }
  function finish() {
    clearTimers();
    active = null;
    setBusy(false);
    updateResultVersion();
  }
  function fail(message, title = 'Unable to run', eventName = null, stage) {
    if (!active) return;
    if (eventName && active.mode !== 'custom') track(eventName, stage);
    if (eventName === 'practice_runtime_failure') {
      retryMode = active.mode;
      retry.textContent = {samples:'Retry samples', submit:'Retry submission', custom:'Retry custom input'}[retryMode];
      retry.hidden = false;
    }
    if (active?.mode === 'custom') customResult.textContent = title;
    terminate(); finish();
    status.textContent = title;
    note.textContent = message;
    note.classList.add('run-warning');
  }
  function resetResults(mode, tests) {
    results.replaceChildren();
    const heading = document.createElement('div');
    heading.className = 'result-intro';
    heading.textContent = mode === 'submit' ? 'Full local suite · All tests are inspectable' : 'Published examples · Fast feedback';
    results.append(heading);
    for (const test of tests) {
      const row = document.createElement('div');
      row.className = 'result-row pending';
      const marker = document.createElement('span'); marker.textContent = '○';
      const content = document.createElement('div'); content.textContent = test.name;
      row.append(marker, content); results.append(row);
    }
    note.classList.remove('run-warning');
  }
  function renderResults(rows, {code, mode, tests}, elapsedMs) {
    const passing = rows.filter(item => item.pass).length;
    const passed = rows.length > 0 && passing === rows.length;
    lastTest = {code, passed, accepted: passed && mode === 'submit'};
    const previouslySolved = store.get('completed', {})?.[problem.id] === true;
    const firstImplementation = !Object.values(store.get('completed', {}) || {}).includes(true);
    store.set('journey', recordPractice(store.get('journey', null), { id: problem.id, day: localDay(), accepted: lastTest.accepted }));
    results.replaceChildren();
    const intro = document.createElement('div');
    intro.className = 'result-intro';
    intro.textContent = `${mode === 'submit' ? 'Full local suite' : 'Sample tests'} · ${passing} of ${rows.length} passed · ${(elapsedMs / 1000).toFixed(2)}s`;
    results.append(intro);
    for (let i = 0; i < rows.length; i++) {
      const result = rows[i];
      const testcase = tests[i];
      const details = document.createElement('details');
      details.className = 'case-detail ' + (result.pass ? 'good' : 'bad');
      if (!result.pass) details.open = true;
      const summary = document.createElement('summary');
      const icon = document.createElement('span'); icon.className = 'case-icon'; icon.textContent = result.pass ? '✓' : '✕';
      const title = document.createElement('span'); title.textContent = testcase.name;
      const verdict = document.createElement('span'); verdict.className = 'case-verdict'; verdict.textContent = result.pass ? 'Passed' : 'Failed';
      summary.append(icon, title, verdict); details.append(summary);
      const body = document.createElement('div'); body.className = 'case-body';
      const caption = document.createElement('strong'); caption.textContent = 'Test assertion'; body.append(caption);
      const code = document.createElement('pre'); code.textContent = testcase.code; body.append(code);
      if (!result.pass) {
        const error = document.createElement('p'); error.className = 'case-error';
        error.textContent = `${result.error_type || 'Error'}${result.location ? ' at ' + result.location : ''}\n${result.error || 'Test failed'}`;
        body.append(error);
        if (result.observations?.length) {
          const heading = document.createElement('strong'); heading.textContent = 'Values at failure'; body.append(heading);
          const table = document.createElement('dl'); table.className = 'failure-values';
          for (const observation of result.observations) {
            const label = document.createElement('dt');
            const expression = document.createElement('code'); expression.textContent = observation.expression; label.append(expression);
            const value = document.createElement('dd');
            const output = document.createElement('pre'); output.textContent = observation.value; value.append(output);
            table.append(label, value);
          }
          body.append(table);
        }
        const guidance = {
          OverflowError: problem.id === 'stable-softmax' ? 'A numeric operation overflowed. For Softmax, subtract the largest scaled logit before exponentiation.'
            : 'A numeric operation overflowed. Check input scales and use a numerically stable formula.',
          SyntaxError: 'Python could not parse this code. Check the indicated line, punctuation and indentation.',
          IndentationError: 'Check indentation: use four spaces for each block and avoid mixing tabs with spaces.',
          TypeError: 'Check the function return type and argument types. A missing return produces None.',
          NameError: 'Check spelling and imports for the name mentioned in the error.',
          IndexError: 'An index is outside the sequence. Check shapes and loop boundaries.'
        }[result.error_type];
        if (guidance) { const help = document.createElement('p'); help.className = 'error-guidance'; help.textContent = guidance; body.append(help); }
      }
      if (result.stdout) {
        const output = document.createElement('strong'); output.textContent = 'Program output'; body.append(output);
        const stdout = document.createElement('pre'); stdout.textContent = result.stdout; body.append(stdout);
      }
      details.append(body); results.append(details);
    }
    status.textContent = passing === rows.length ? `✓ ${passing}/${rows.length} passed` : `${passing}/${rows.length} passed`;
    if (lastTest.accepted) {
      track('practice_pass');
      Object.assign(solved, store.get('completed', {}) || {});
      solved[problem.id] = true;
      store.set('completed', solved);
      if (editor.value === code) rememberDraft(false);
      updateCompletion();
      $('#success-title').textContent = firstImplementation ? 'First implementation unlocked!' : previouslySolved ? 'Review complete' : 'Implementation complete';
      $('#success-message').textContent = 'All published tests passed. Explore the reasoning, then try the next related exercise.';
      note.textContent = 'Accepted by the complete local test suite. This is not a secure server-side submission.';
    } else if (passing === rows.length) {
      note.textContent = 'Samples passed. Press Submit to check all published tests and save a solved mark.';
    } else {
      note.textContent = 'Open a failed case to inspect its assertion, error type, expected/actual values (when available), and output.';
    }
  }
  function ensureWorker() {
    if (worker) return worker;
    worker = new Worker(new URL('./runner.worker.js', import.meta.url));
    worker.onmessage = event => {
      const data = event.data;
      if (!active || data.requestId !== active.id) return;
      if (data.type === 'loading') {
        status.textContent = 'Downloading Python runtime…';
        note.textContent = 'Step 1 of 2: downloading and preparing Python. Your tests have not started. Later runs on this page reuse the environment.';
      } else if (data.type === 'ready' || data.type === 'running') {
        if (data.type === 'running') {
          active.runningAt = performance.now();
          note.textContent = 'Step 2 of 2: running your tests locally. No code is sent to our server.';
        }
        clearTimeout(loadingTimer);
        status.textContent = active.mode === 'custom' ? 'Running custom input…' : 'Running ' + (active.mode === 'submit' ? 'full suite' : 'samples') + '…';
        // Enforce a wall-clock limit even for Python code that never yields.
        clearTimeout(executionTimer);
        executionTimer = setTimeout(() => fail('Your code or tests exceeded the 15-second execution limit. The Python worker was stopped; try a bounded implementation.', 'Time limit exceeded', 'practice_execution_timeout'), 15000);
      } else if (data.type === 'progress') {
        status.textContent = `Running ${data.finished}/${data.total} tests…`;
        clearTimeout(executionTimer);
        executionTimer = setTimeout(() => fail('No test completed within 15 seconds. The Python worker was stopped.', 'Time limit exceeded', 'practice_execution_timeout'), 15000);
      } else if (data.type === 'error') {
        if (data.stage === 'python_load') {
          fail('Python could not download or initialize. Check your connection and retry with your current code.', 'Python unavailable', 'practice_runtime_failure', 'python_load');
        } else {
          fail('Python stopped unexpectedly. Retry with your current code in a fresh environment.', 'Runtime error', 'practice_runtime_failure', 'runtime');
        }
      } else if (data.type === 'custom-result') {
        lastExperiment = active;
        const result = data.result;
        customResult.replaceChildren();
        const caption = document.createElement('strong'); caption.textContent = result.pass ? 'Returned value' : 'Experiment error'; customResult.append(caption);
        const output = document.createElement('pre'); output.textContent = result.pass ? result.value : `${result.error_type}: ${result.error}`; customResult.append(output);
        if (result.stdout) {
          const label = document.createElement('strong'); label.textContent = 'Program output'; customResult.append(label);
          const stdout = document.createElement('pre'); stdout.textContent = result.stdout; customResult.append(stdout);
        }
        status.textContent = result.pass ? 'Experiment complete' : 'Experiment error';
        note.textContent = 'Custom experiments do not change your solved marks. Submit to check the full suite.';
        finish();
      } else if (data.type === 'results') {
        track('practice_results');
        const finishedAt = performance.now();
        const runningAt = active.runningAt || active.startedAt;
        metrics.hidden = false;
        metrics.textContent = `Python setup: ${((runningAt - active.startedAt) / 1000).toFixed(2)}s · Tests: ${((finishedAt - runningAt) / 1000).toFixed(2)}s`;
        renderResults(data.results, active, finishedAt - runningAt);
        finish();
      }
    };
    const current = worker;
    worker.onerror = () => {
      if (worker !== current) return;
      if (!active) { terminate(); return; }
      fail('The Python worker stopped. Check your browser settings and retry.', 'Runtime blocked', 'practice_runtime_failure', 'worker_error');
    };
    return worker;
  }
  function execute(mode, isRetry = false) {
    if (active) return;
    retryMode = null;
    retry.hidden = true;
    if (problem.id === 'stable-softmax' && editor.value.trim() === problem.starter.trim()) {
      const message = 'Replace pass with your Softmax implementation, then run the code.';
      if (mode === 'custom') customResult.textContent = message;
      else {
        status.textContent = 'Starter code';
        note.textContent = message;
      }
      editor.focus();
      return;
    }
    if (isRetry && mode !== 'custom') track('practice_runtime_retry');
    if (mode === 'samples') track('practice_run');
    if (mode === 'submit') track('practice_submit');
    const tests = mode === 'custom' ? [] : mode === 'submit' ? problem.tests : problem.tests.slice(0, sampleCount);
    if (mode === 'custom' && !customCall.value.trim()) { customCall.focus(); return; }
    const requestId = ++sequence;
    const code = editor.value;
    success.hidden = true;
    metrics.hidden = true;
    store.set('draft:' + problem.id, code);
    if (mode === 'custom') {
      lastExperiment = null;
      customResult.textContent = 'Running custom input…'; note.classList.remove('run-warning');
    } else {
      lastTest = null;
      resetResults(mode, tests);
    }
    active = { id: requestId, tests, mode, code, call: customCall.value, startedAt: performance.now() };
    setBusy(true);
    updateResultVersion();
    status.textContent = 'Preparing Python…';
    note.textContent = 'Local execution in your browser · No code sent to our server.';
    loadingTimer = setTimeout(() => fail('Could not load Python within 90 seconds. Check your internet connection or CDN access.', 'Load timeout', 'practice_runtime_failure', 'load_timeout'), 90000);
    try { ensureWorker().postMessage({ type: 'run', requestId, code, tests, mode, call: active.call, functionName: problem.functionName }); }
    catch { fail('The browser could not start the Python worker. Check your browser settings and retry.', 'Runtime blocked', 'practice_runtime_failure', 'worker_start'); }
  }
  retry.addEventListener('click', () => { if (retryMode) execute(retryMode, true); });
  runSamples.addEventListener('click', () => execute('samples'));
  submit.addEventListener('click', () => execute('submit'));
  runCustom.addEventListener('click', () => execute('custom'));
  stop.addEventListener('click', () => { if (!active) return; if (active.mode === 'custom') customResult.textContent = 'Stopped'; terminate(); finish(); status.textContent = 'Stopped'; note.textContent = 'Execution stopped; the Python runtime will reload on the next run.'; });
  editor.disabled = runSamples.disabled = submit.disabled = false;
  window.addEventListener('pagehide', terminate, { once: true });
}
