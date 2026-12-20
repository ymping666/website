// Only send predefined practice actions and a published problem identifier.
// No editor contents, test details, free-form input, or stored progress are sent.
const events = new Set(['practice_run', 'practice_submit', 'practice_pass', 'practice_next', 'practice_results', 'practice_runtime_failure', 'practice_runtime_retry', 'practice_execution_timeout']);
const failureStages = new Set(['worker_start','worker_error','python_load','load_timeout','runtime']);

const paddingGroups = new Set(['padding_direct','padding_quiz']);
const experiment = group => paddingGroups.has(group) ? { experiment_group: group } : {};

export function trackPractice(target, name, problemId, language, group, failureStage) {
  if (!events.has(name) || typeof problemId !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(problemId)) return;
  if (typeof target?.gtag !== 'function') return;
  try {
    target.gtag('event', name, {
      problem_id: problemId,
      content_language: language === 'zh-CN' ? 'zh' : 'en',
      ...experiment(group),
      ...(name === 'practice_runtime_failure' && failureStages.has(failureStage) ? {failure_stage: failureStage} : {}),
      transport_type: 'beacon'
    });
  } catch {
    // Analytics must never prevent a learner from using the workbench.
  }
}

export function trackPaddingLanding(target, language, group) {
  if (!paddingGroups.has(group) || typeof target?.gtag !== 'function') return;
  try {
    target.gtag('event', 'practice_entry', {
      entry_point: 'padding_mask_trial',
      exercise_id: 'attention-key-padding-mask',
      content_language: language === 'zh-CN' ? 'zh' : 'en',
      ...experiment(group),
      transport_type: 'beacon'
    });
  } catch {
    // The trial can still load without analytics.
  }
}

const labEvents = new Set(['lab_run', 'lab_results', 'lab_pass', 'lab_runtime_failure', 'lab_load_timeout', 'lab_execution_timeout', 'lab_stop', 'lab_counterexample']);
const labModes = new Set(['experiment', 'samples', 'group', 'regression', 'quick_review']);
const entryPoints = new Set(['home_starter', 'home_labs', 'labs_starter', 'labs_catalog', 'labs_quick_review', 'problem_catalog_review', 'agent_problem_review', 'home_quick_review']);
const sources = new Map([['editorials','editorial'],['practice-sets','practice_set'],['concepts','concept'],['tracks','topic'],['problems','problem_catalog']]);

export function trackPrediction(target, id, language) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || typeof target?.gtag !== 'function') return;
  try {
    target.gtag('event', 'quick_check_answer', {
      exercise_id: id, entry_point: id === 'load-balancer-review' ? 'home_check' : 'editorial_check',
      content_language: language === 'zh-CN' ? 'zh' : 'en', transport_type: 'beacon'
    });
  } catch { /* A blocked tag must not affect feedback. */ }
}

export function trackLab(target, name, labId, language, mode) {
  if (!labEvents.has(name) || !labModes.has(mode) || typeof labId !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(labId)) return;
  if (typeof target?.gtag !== 'function') return;
  try {
    target.gtag('event', name, {
      lab_id: labId,
      content_language: language === 'zh-CN' ? 'zh' : 'en',
      run_mode: mode,
      transport_type: 'beacon'
    });
  } catch {
    // Analytics must never interrupt a lab.
  }
}

export function bindPracticeEntries(document, target) {
  document.addEventListener('click', event => {
    const link = event.target.closest?.('a[href]');
    if (!link || typeof target?.gtag !== 'function') return;
    let entry = link.dataset.practiceEntry;
    let exerciseId = link.dataset.exerciseId;
    if (!entry) {
      // Use only the fixed source section and the linked exercise, never URL parameters.
      if (!link.closest('main') || link.origin !== target.location.origin) return;
      const section = target.location.pathname.match(/\/(editorials|practice-sets|concepts|tracks|problems)\/(?:[a-z0-9-]+\/)?$/)?.[1];
      if (!sources.has(section) || (section === 'problems' && !document.querySelector('#catalog-list'))) return;
      entry = sources.get(section);
      exerciseId = link.pathname.match(/\/problems\/([a-z0-9-]+)\/$/)?.[1];
    } else if (!entryPoints.has(entry)) return;
    if (typeof exerciseId !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(exerciseId)) return;
    try {
      target.gtag('event', 'practice_entry', {
        entry_point: entry,
        exercise_id: exerciseId,
        content_language: document.documentElement.lang === 'zh-CN' ? 'zh' : 'en',
        transport_type: 'beacon'
      });
    } catch {
      // The link must continue to work when analytics is unavailable.
    }
  });
}
