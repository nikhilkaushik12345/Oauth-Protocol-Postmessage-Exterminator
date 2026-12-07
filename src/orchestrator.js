'use strict';
// Phase 7 — research orchestration.
// A bounded investigation is a set of tasks with an owner agent, a kind,
// a per-task budget, and a shared evidence pool. The orchestrator:
//   - runs listener-discovery / origin-analysis / regex-analysis / dataflow
//     tasks through the REAL analyser (analyzeFile) — never canned results;
//   - merges evidence by canonical entity ID (dedupe by ID across tasks);
//   - detects contradictions (same entity, conflicting origin states);
//   - collects and prioritises unresolved questions;
//   - enforces a per-task timeout/budget field (a task that runs longer
//     than its budget is recorded as 'timeout' with its partial results
//     kept, never silently dropped).
// Runtime tasks cannot execute in this phase (synthetic fixtures only, no
// live browser run wired): they are recorded as 'blocked' with an explicit
// limitation and an unresolved question, not faked as done.
// No LLM is called; every step is deterministic.
const { performance } = require('perf_hooks');
const { analyzeFile } = require('./analyze');
const { markDuplicates } = require('./verify');

const TASK_KINDS = ['listener-discovery', 'origin-analysis', 'regex-analysis', 'dataflow', 'runtime', 'review'];
const DEFAULT_BUDGET_MS = 5000;

function newTask(spec, i) {
  return {
    id: spec.id || `task-${i + 1}`,
    agent: spec.agent || 'unassigned',
    kind: spec.kind,
    input: spec.input || {},
    status: 'pending',
    observations: [],
    evidenceIds: [],
    hypotheses: [],
    contradictions: [],
    unresolvedQuestions: [],
    coverage: {},
    limitations: [],
    budgetMs: spec.budgetMs !== undefined ? spec.budgetMs : DEFAULT_BUDGET_MS,
    durationMs: null,
    error: null,
  };
}

// Pure contradiction check over origin analyses: same listener entity with
// two different origin states cannot both be right.
function detectContradictions(originAnalyses) {
  const byListener = new Map();
  for (const o of originAnalyses || []) {
    if (!byListener.has(o.listenerId)) byListener.set(o.listenerId, []);
    byListener.get(o.listenerId).push(o);
  }
  const out = [];
  for (const [listenerId, list] of byListener.entries()) {
    const states = [...new Set(list.map((o) => o.state))];
    if (states.length > 1) {
      out.push({ entityId: listenerId, kind: 'CONFLICTING_ORIGIN_STATE', states, sources: list.map((o) => o.filePath || o.source || 'unknown') });
    }
  }
  return out;
}

function mergeEvidence(target, analysis) {
  // Dedupe by canonical entity/evidence ID across tasks.
  for (const e of analysis.entities || []) {
    if (!target.entities.has(e.id)) target.entities.set(e.id, e);
  }
  for (const ev of analysis.evidence || []) {
    if (!target.evidence.has(ev.id)) target.evidence.set(ev.id, ev);
  }
  return target;
}

function questionPriority(q) {
  return q.priority === 'HIGH' ? 0 : q.priority === 'MEDIUM' ? 1 : 2;
}

function runAnalysisTask(task, file) {
  const analysis = analyzeFile(file);
  task.observations.push(
    { kind: 'listeners', value: analysis.listeners.length },
    { kind: 'senders', value: analysis.senders.length },
    { kind: 'originStates', value: analysis.originAnalyses.map((o) => o.state) },
  );
  task.evidenceIds.push(...(analysis.evidence || []).map((e) => e.id));
  task.coverage = {
    listeners: analysis.listeners.length,
    senders: analysis.senders.length,
    originStates: analysis.originAnalyses.map((o) => o.state),
    parseOk: analysis.parseOk,
  };
  for (const o of analysis.originAnalyses) {
    if (o.state === 'UNKNOWN') {
      task.unresolvedQuestions.push({ priority: 'HIGH', text: `Listener ${o.listenerId}: origin state UNKNOWN — callback or validation unresolved`, relatedEntities: [o.listenerId] });
    }
    for (const op of o.operations || []) {
      if (!op.validationLinked) {
        task.unresolvedQuestions.push({ priority: 'HIGH', text: `Listener ${o.listenerId}: ${op.kind} operation is unguarded (state ${o.state})`, relatedEntities: [o.listenerId] });
      }
    }
  }
  for (const d of analysis.dataflows || []) {
    for (const step of d.chain || []) {
      if (step.kind === 'helper-call' && step.resolution === 'PARTIALLY_RESOLVED') {
        task.unresolvedQuestions.push({ priority: 'MEDIUM', text: `Listener ${d.listenerId}: dataflow through helper ${step.fn} is only partially resolved`, relatedEntities: [d.listenerId] });
      }
    }
  }
  if (!analysis.parseOk) {
    task.unresolvedQuestions.push({ priority: 'HIGH', text: `File ${file} failed to parse; no listener analysis is trustworthy`, relatedEntities: [] });
    task.limitations.push('parse failed; results are partial');
  }
  return analysis;
}

function runInvestigation({ files = [], tasks = [], defaultBudgetMs = DEFAULT_BUDGET_MS } = {}) {
  const investigation = {
    id: `inv:${Date.now().toString(36)}`,
    files: [...files],
    tasks: [],
    entities: new Map(),
    evidence: new Map(),
    contradictions: [],
    unresolvedQuestions: [],
    summary: {},
  };
  const allOriginAnalyses = [];
  const startedAt = performance.now();

  tasks.forEach((spec, i) => {
    const task = newTask({ ...spec, budgetMs: spec.budgetMs !== undefined ? spec.budgetMs : defaultBudgetMs }, i);
    const t0 = performance.now();
    try {
      if (!TASK_KINDS.includes(task.kind)) throw new Error(`unknown task kind ${task.kind}`);
      if (['listener-discovery', 'origin-analysis', 'regex-analysis', 'dataflow'].includes(task.kind)) {
        const file = task.input.file;
        if (!file) throw new Error(`task ${task.id} (${task.kind}) requires input.file`);
        const analysis = runAnalysisTask(task, file);
        mergeEvidence(investigation, analysis);
        for (const o of analysis.originAnalyses) allOriginAnalyses.push({ ...o, filePath: file });
        task.status = 'done';
      } else if (task.kind === 'runtime') {
        task.status = 'blocked';
        task.limitations.push('runtime observation is not wired in this phase (synthetic fixtures only); no live browser run was attempted');
        task.unresolvedQuestions.push({ priority: 'MEDIUM', text: `Runtime observation for ${task.input.file || task.input.listenerId || 'target'} was not collected — static findings remain unconfirmed by execution`, relatedEntities: task.input.listenerId ? [task.input.listenerId] : [] });
      } else if (task.kind === 'review') {
        const findings = task.input.findings || [];
        const marked = markDuplicates(findings);
        const dups = marked.filter((f) => f.findingState === 'DUPLICATE');
        task.observations.push({ kind: 'findingsReviewed', value: findings.length }, { kind: 'duplicatesFound', value: dups.length });
        task.hypotheses.push(...(task.input.hypotheses || []));
        if (dups.length) task.unresolvedQuestions.push({ priority: 'LOW', text: `${dups.length} duplicate finding(s) collapsed to canonical records`, relatedEntities: dups.map((d) => d.listenerId) });
        task.status = 'done';
      }
    } catch (err) {
      task.status = 'failed';
      task.error = err.message;
    }
    task.durationMs = performance.now() - t0;
    if (task.status === 'done' && task.durationMs > task.budgetMs) {
      task.status = 'timeout';
      task.limitations.push(`task exceeded its ${task.budgetMs}ms budget (${task.durationMs.toFixed(1)}ms); partial results kept, not silently dropped`);
    }
    investigation.tasks.push(task);
  });

  investigation.contradictions = detectContradictions(allOriginAnalyses);
  for (const t of investigation.tasks) {
    for (const c of investigation.contradictions) {
      if (!t.contradictions.some((x) => x.entityId === c.entityId)) t.contradictions.push(c);
    }
  }
  const seen = new Set();
  const questions = [];
  for (const t of investigation.tasks) {
    for (const q of t.unresolvedQuestions) {
      const key = `${q.priority}|${q.text}`;
      if (!seen.has(key)) { seen.add(key); questions.push(q); }
    }
  }
  investigation.unresolvedQuestions = questions.sort((a, b) => questionPriority(a) - questionPriority(b));
  investigation.summary = {
    tasksTotal: investigation.tasks.length,
    tasksDone: investigation.tasks.filter((t) => t.status === 'done').length,
    tasksFailed: investigation.tasks.filter((t) => t.status === 'failed').length,
    tasksTimeout: investigation.tasks.filter((t) => t.status === 'timeout').length,
    tasksBlocked: investigation.tasks.filter((t) => t.status === 'blocked').length,
    entities: investigation.entities.size,
    evidenceRecords: investigation.evidence.size,
    contradictions: investigation.contradictions.length,
    unresolvedQuestions: investigation.unresolvedQuestions.length,
    durationMs: performance.now() - startedAt,
  };
  // Serialisable snapshot (Maps -> arrays) for callers that JSON-stringify.
  investigation.entities = [...investigation.entities.values()];
  investigation.evidence = [...investigation.evidence.values()];
  return investigation;
}

module.exports = { runInvestigation, detectContradictions, mergeEvidence, TASK_KINDS, DEFAULT_BUDGET_MS };
