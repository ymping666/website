import { createStore, recordPractice, localDay } from './progress.mjs';
import { mountProgressUI } from './progress-ui.js';
import { initLanguage, confirmLocalized } from './i18n.js';
import { mountEditor } from './editor.js';
import { trackPractice, bindPracticeEntries } from './practice-analytics.mjs';
bindPracticeEntries(document, window);
initLanguage();
const $ = selector => document.querySelector(selector);
const $$ = selector => Array.from(document.querySelectorAll(selector));
// Preserve v0.4/v0.5 user drafts and solved records after upgrades.
const store = createStore(() => localStorage, () => window.dispatchEvent(new Event('fc-progress-change')));
const initialSolved = store.get('completed', {});
const solved = initialSolved && typeof initialSolved === 'object' && !Array.isArray(initialSolved) ? initialSolved : {};
mountProgressUI(store).catch(() => {
  const notice = $('#global-storage-notice');
  if (notice) { notice.hidden = false; notice.textContent = 'The progress dashboard could not load. Your saved drafts are still available; reload to retry.'; }
});
for (const element of $$('[data-solved]')) {
  if (solved[element.dataset.solved]) { element.textContent = '✓'; element.classList.add('done'); }
}
if ($('#catalog-list')) {
  const filter = () => {
    const query = ($('#query').value || '').toLowerCase().trim();
    const track = $('#track-filter').value;
    const difficulty = $('#level-filter').value;
    const progress = $('#progress-filter')?.value || 'all';
    const completedNow = store.get('completed', {}) || {};
    let count = 0;
    for (const row of $$('.problem-row')) {
      const done = completedNow[row.querySelector('[data-solved]').dataset.solved] === true;
      const visible = (!query || row.dataset.title.includes(query)) && (track === 'all' || row.dataset.track === track) && (difficulty === 'all' || row.dataset.level === difficulty) && (progress === 'all' || (progress === 'solved' ? done : !done));
      row.hidden = !visible;
      count += Number(visible);
    }
    $('#catalog-empty').hidden = count > 0;
  };
  ['#query', '#track-filter', '#level-filter', '#progress-filter'].forEach(selector => $(selector)?.addEventListener('input', filter));
}

if ($('#challenge-json')) {
  const problem = JSON.parse($('#challenge-json').textContent);
  const track = name => trackPractice(window, name, problem.id, document.documentElement.lang);
  for (const link of $$('[data-next-practice]')) link.addEventListener('click', () => track('practice_next'));
  const editor = $('#code-editor');
  const saved = $('#editor-save');
  const status = $('#status');
  const results = $('#test-results');
  const note = $('#run-note');
  const runSamples = $('#run-samples');
  const submit = $('#submit-solution');
  const stop = $('#stop-execution');
  const completed = $('#completion-indicator');
  const success = $('#success-panel');
  const metrics = $('#runtime-metrics');
  const runCustom = $('#run-custom');
  const customCall = $('#custom-call');
  const customResult = $('#custom-result');
  const sampleCount = Math.min(2, problem.tests.length);
  let worker = null;
  let loadingTimer = null;
  let executionTimer = null;
  let active = null;
  let sequence = 0;
  let hintIndex = 0;

  editor.value = store.get('draft:' + problem.id, problem.starter);
  const editorUI = mountEditor(editor);
  customCall.value = store.get('custom:' + problem.id, problem.customCall);
  customCall.addEventListener('input', () => store.set('custom:' + problem.id, customCall.value));
  const updateCompletion = () => {
    completed.hidden = !store.get('completed', {})?.[problem.id];
    if (!completed.hidden) completed.textContent = '✓ Solved locally';
  };
  updateCompletion();
  window.addEventListener('storage', updateCompletion);
  window.addEventListener('fc-progress-change', updateCompletion);
  editor.addEventListener('input', () => { success.hidden = true; const ok = store.set('draft:' + problem.id, editor.value); saved.textContent = ok ? 'Draft saved on this browser' : 'Draft not saved · Download a backup'; });
  editor.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      (event.shiftKey ? submit : runSamples).click();
    }
  });
  $('#reset-code').addEventListener('click', () => {
    if (editor.value !== problem.starter && !confirmLocalized('Restore the original starter code? Your current draft will be replaced.')) return;
    editor.value = problem.starter;
    editorUI.refresh();
    success.hidden = true;
    const ok = store.set('draft:' + problem.id, problem.starter);
    saved.textContent = ok ? 'Starter restored and saved' : 'Starter restored · Not saved · Download a backup';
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
  }
  function fail(message, title = 'Unable to run', eventName = null) {
    if (eventName && active && active.mode !== 'custom') track(eventName);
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
  function renderResults(rows, mode, tests, elapsedMs) {
    const passing = rows.filter(item => item.pass).length;
    const previouslySolved = store.get('completed', {})?.[problem.id] === true;
    const firstImplementation = !Object.values(store.get('completed', {}) || {}).includes(true);
    store.set('journey', recordPractice(store.get('journey', null), { id: problem.id, day: localDay(), accepted: rows.length > 0 && passing === rows.length && mode === 'submit' }));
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
    if (rows.length > 0 && passing === rows.length && mode === 'submit') {
      track('practice_pass');
      Object.assign(solved, store.get('completed', {}) || {});
      solved[problem.id] = true;
      store.set('completed', solved);
      updateCompletion();
      success.hidden = false;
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
        fail('Python runtime error: ' + data.error + '. Check your network and retry.', 'Runtime error', 'practice_runtime_failure');
      } else if (data.type === 'custom-result') {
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
        renderResults(data.results, active.mode, active.tests, finishedAt - runningAt);
        finish();
      }
    };
    worker.onerror = () => fail('Python worker could not load. Your browser or network may block the Pyodide CDN.', 'Runtime blocked', 'practice_runtime_failure');
    return worker;
  }
  function execute(mode) {
    if (active) return;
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
    if (mode === 'samples') track('practice_run');
    if (mode === 'submit') track('practice_submit');
    const tests = mode === 'custom' ? [] : mode === 'submit' ? problem.tests : problem.tests.slice(0, sampleCount);
    if (mode === 'custom' && !customCall.value.trim()) { customCall.focus(); return; }
    const requestId = ++sequence;
    const code = editor.value;
    success.hidden = true;
    metrics.hidden = true;
    store.set('draft:' + problem.id, code);
    if (mode === 'custom') { customResult.textContent = 'Running custom input…'; note.classList.remove('run-warning'); }
    else resetResults(mode, tests);
    active = { id: requestId, tests, mode, startedAt: performance.now() };
    setBusy(true);
    status.textContent = 'Preparing Python…';
    note.textContent = 'Local execution in your browser · No code sent to our server.';
    loadingTimer = setTimeout(() => fail('Could not load Python within 90 seconds. Check your internet connection or CDN access.', 'Load timeout', 'practice_runtime_failure'), 90000);
    try { ensureWorker().postMessage({ type: 'run', requestId, code, tests, mode, call: customCall.value, functionName: problem.functionName }); }
    catch (error) { fail('Unable to start Python: ' + error.message, 'Runtime blocked', 'practice_runtime_failure'); }
  }
  runSamples.addEventListener('click', () => execute('samples'));
  submit.addEventListener('click', () => execute('submit'));
  runCustom.addEventListener('click', () => execute('custom'));
  stop.addEventListener('click', () => { if (!active) return; if (active.mode === 'custom') customResult.textContent = 'Stopped'; terminate(); finish(); status.textContent = 'Stopped'; note.textContent = 'Execution stopped; the Python runtime will reload on the next run.'; });
  window.addEventListener('pagehide', terminate, { once: true });
}
