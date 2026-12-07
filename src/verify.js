'use strict';
// Phase 6 — verification of findings.
// A finding is a claim about one listener (identified by its stable ID)
// derived from a v2 analysis. Verification never re-guesses: it searches
// for counter-evidence, tracks a deterministic state machine, and records
// what runtime did NOT observe instead of assuming it.
//
// Finding states:
//   OBSERVED -> UNDER_INVESTIGATION -> EVIDENCE_SUPPORTED
//     -> INDEPENDENTLY_REVIEWED -> VERIFIED
//   plus terminal states INCONCLUSIVE / REJECTED / DUPLICATE.
//
// VERIFIED is deliberately hard: it requires >= 2 supporting evidence
// records, zero unresolved counter-evidence, and an independent-review
// flag. No LLM is called anywhere in this module; every check is a pure
// function over the analysis (plus an optional source re-scan and an
// optional runtime-observations array supplied by the caller).
const { parseSource } = require('./parser');
const { discover, exprStr } = require('./discovery');
const { scriptHash } = require('./ids');

// Finding records need unique instance IDs: two sightings of the same
// listener are two records with the same listenerId but different ids,
// so duplicate-marking can tell the canonical record from its duplicates.
let findingCounter = 0;

const STATES = ['OBSERVED', 'UNDER_INVESTIGATION', 'EVIDENCE_SUPPORTED', 'INDEPENDENTLY_REVIEWED', 'VERIFIED', 'INCONCLUSIVE', 'REJECTED', 'DUPLICATE'];

// Deterministic transition rules. `opts` carries the facts a transition
// may depend on: { supportingCount, unresolvedCounterCount, independentReview, refutingCounterEvidence }.
const TRANSITIONS = {
  OBSERVED: ['UNDER_INVESTIGATION'],
  UNDER_INVESTIGATION: ['EVIDENCE_SUPPORTED', 'INCONCLUSIVE', 'REJECTED'],
  EVIDENCE_SUPPORTED: ['INDEPENDENTLY_REVIEWED', 'INCONCLUSIVE', 'REJECTED'],
  INDEPENDENTLY_REVIEWED: ['VERIFIED', 'INCONCLUSIVE', 'REJECTED'],
  VERIFIED: [],
  INCONCLUSIVE: [],
  REJECTED: [],
  DUPLICATE: [],
};

function transition(finding, to, opts = {}) {
  const from = finding.findingState;
  if (!STATES.includes(to)) return { ok: false, reason: `unknown finding state ${to}` };
  if (!(TRANSITIONS[from] || []).includes(to)) {
    return { ok: false, reason: `illegal transition ${from} -> ${to}` };
  }
  const supporting = opts.supportingCount !== undefined ? opts.supportingCount : (finding.supportingEvidence || []).length;
  const unresolved = opts.unresolvedCounterCount !== undefined ? opts.unresolvedCounterCount : unresolvedCounterEvidence(finding).length;
  if (to === 'EVIDENCE_SUPPORTED' && supporting < 1) {
    return { ok: false, reason: 'EVIDENCE_SUPPORTED requires >= 1 supporting evidence record' };
  }
  if (to === 'INDEPENDENTLY_REVIEWED' && !opts.independentReview) {
    return { ok: false, reason: 'INDEPENDENTLY_REVIEWED requires an independent-review flag' };
  }
  if (to === 'REJECTED' && !opts.refutingCounterEvidence && unresolved < 1) {
    return { ok: false, reason: 'REJECTED requires unresolved counter-evidence or an explicit reviewer decision' };
  }
  if (to === 'VERIFIED') {
    if (!opts.independentReview) return { ok: false, reason: 'VERIFIED requires an independent-review flag' };
    if (supporting < 2) return { ok: false, reason: `VERIFIED requires >= 2 supporting evidence records (have ${supporting})` };
    if (unresolved > 0) return { ok: false, reason: `VERIFIED requires zero unresolved counter-evidence (have ${unresolved})` };
  }
  return { ok: true, finding: { ...finding, findingState: to } };
}

function unresolvedCounterEvidence(finding) {
  return (finding.counterEvidence || []).filter((c) => !c.resolved);
}

function resolveCounterEvidence(finding, kind, resolution = 'resolved by reviewer') {
  const counterEvidence = (finding.counterEvidence || []).map((c) =>
    (c.kind === kind && !c.resolved ? { ...c, resolved: true, resolution } : c));
  return { ...finding, counterEvidence };
}

// --- counter-evidence search -------------------------------------------------
function walk(node, fn, parent = null) {
  if (!node || typeof node.type !== 'string') return;
  fn(node, parent);
  for (const k of Object.keys(node)) {
    if (k === 'loc' || k === 'start' || k === 'end') continue;
    const v = node[k];
    if (Array.isArray(v)) v.forEach((c) => walk(c, fn, node));
    else if (v && typeof v.type === 'string') walk(v, fn, node);
  }
}

// Re-scan the listener callback from source, using the same parser and
// discovery the analyser uses (no re-implementation). Returns the callback
// AST node for the listener, or null when it cannot be recovered.
function callbackNodeFor({ source, filePath, listenerId }) {
  if (!source) return null;
  try {
    const parsed = parseSource({ content: source, filePath: filePath || '<inline>' });
    if (!parsed.ok || !parsed.ast) return null;
    const { listeners } = discover({ ast: parsed.ast, content: source, filePath: filePath || '<inline>', hash: scriptHash(source) });
    const match = listeners.find((l) => l.id === listenerId);
    return match ? match._callbackNode || null : null;
  } catch { return null; }
}

function findCounterEvidence({ analysis, origin, dataflow, listener, source }) {
  const counter = [];
  const validations = origin.validations || [];
  const operations = origin.operations || [];

  // (a1) Validation that runs AFTER the sink does not guard it (fixture 15).
  // Static state alone says EXACT_ORIGIN_VALIDATION; the operation line
  // proves the sink ran first.
  for (const op of operations) {
    if (op.validationLinked) continue;
    const opLine = op.location && op.location.start ? op.location.start.line : null;
    const laterValidation = validations.find((v) => {
      const vLine = v.location && v.location.start ? v.location.start.line : null;
      return opLine !== null && vLine !== null && vLine > opLine;
    });
    if (laterValidation) {
      counter.push({
        kind: 'VALIDATION_AFTER_SINK', resolved: false,
        detail: `${op.kind} at line ${opLine} runs before validation at line ${laterValidation.location.start.line} (${laterValidation.kind}); operation is unguarded`,
        location: op.location, evidence: `origin state ${origin.state} with unguarded ${op.kind}`,
      });
    }
  }

  // (a2) Indirect (helper) validation whose helper body was never resolved:
  // the static state may overstate what was actually checked.
  for (const v of validations) {
    if (v.kind === 'INDIRECT_VALIDATION' && v.helperResolved === false) {
      counter.push({
        kind: 'HELPER_VALIDATION_UNRESOLVED', resolved: false,
        detail: `validation delegates to helper ${v.checkedValue}, whose body was not analysed; the check itself is unverified`,
        location: v.location, evidence: `INDIRECT_VALIDATION helperResolved=false`,
      });
    }
  }

  // Source re-scan: wrong value checked, and early returns before the sink.
  const fnNode = callbackNodeFor({ source, filePath: analysis.filePath, listenerId: listener.id });
  if (source && !fnNode) {
    counter.push({
      kind: 'CALLBACK_UNRECOVERABLE', resolved: false,
      detail: 'source was supplied but the listener callback AST could not be recovered; source-level counter-evidence checks did not run',
      location: null, evidence: 'discovery returned no callback node for this listener',
    });
  }
  if (fnNode) {
    // (a3) A check on event.data.origin instead of event.origin (fixture 16).
    walk(fnNode, (n) => {
      if (n.type === 'BinaryExpression' && ['===', '!==', '==', '!='].includes(n.operator)) {
        const s = exprStr(n);
        if (/\.data\.origin\b/.test(s)) {
          counter.push({
            kind: 'WRONG_VALUE_CHECKED', resolved: false,
            detail: `comparison checks ${s.trim()} — event.data.origin, not event.origin; attacker-controlled data can satisfy it`,
            location: null, evidence: s.trim(),
          });
        }
      }
    });
    // (a4) An early-return branch before the sink whose test is NOT a
    // validation: the sink may never be reached, so a "sink runs" finding
    // is contradicted. A return-guard whose test IS the validation is a
    // guard, not counter-evidence.
    const valExprs = validations.map((v) => v.expression);
    for (const op of operations) {
      const opLine = op.location && op.location.start ? op.location.start.line : null;
      if (opLine === null) continue;
      walk(fnNode, (n) => {
        if (n.type !== 'IfStatement' || !n.loc || n.loc.start.line >= opLine) return;
        const cons = n.consequent;
        const returns = cons && ((cons.type === 'BlockStatement' && cons.body.some((s) => s.type === 'ReturnStatement' || s.type === 'ThrowStatement')) || cons.type === 'ReturnStatement' || cons.type === 'ThrowStatement');
        if (!returns) return;
        const testStr = exprStr(n.test);
        const isValidationGuard = valExprs.some((e) => e && (testStr.includes(e.slice(0, 40)) || e.includes(testStr.slice(0, 40))));
        if (!isValidationGuard) {
          counter.push({
            kind: 'EARLY_RETURN_BEFORE_SINK', resolved: false,
            detail: `early return at line ${n.loc.start.line} on \`${testStr}\` precedes the ${op.kind} sink at line ${opLine}; the sink may never execute`,
            location: { start: { line: n.loc.start.line, column: n.loc.start.column } }, evidence: testStr,
          });
        }
      });
    }
  }
  return counter;
}

function verifyFinding(analysis, listenerId, { source = null, runtimeObservations = [] } = {}) {
  const origin = (analysis.originAnalyses || []).find((o) => o.listenerId === listenerId);
  const dataflow = (analysis.dataflows || []).find((d) => d.listenerId === listenerId);
  const listener = (analysis.listeners || []).find((l) => l.id === listenerId);
  if (!origin || !listener) throw new Error(`no origin analysis / listener for ${listenerId}`);
  const supportingEvidence = [];
  supportingEvidence.push({ kind: 'STATIC_ORIGIN_STATE', detail: `origin state ${origin.state}: ${origin.reason}`, resolution: origin.resolution || 'UNKNOWN' });
  for (const op of origin.operations || []) {
    if (op.validationLinked) {
      supportingEvidence.push({ kind: 'GUARDED_OPERATION', detail: `${op.kind} guarded (${op.guardKind})`, resolution: 'EXACTLY_RESOLVED' });
    }
  }
  for (const step of (dataflow && dataflow.chain) || []) {
    if (step.resolution === 'CONFIRMED') {
      supportingEvidence.push({ kind: 'DATAFLOW_CONFIRMED', detail: `${step.kind} step confirmed${step.fn ? ` via ${step.fn}` : ''}`, resolution: 'CONFIRMED' });
    }
  }
  const counterEvidence = findCounterEvidence({ analysis, origin, dataflow, listener, source });

  // (a5) Runtime observations: a supplied observation that disagrees with
  // the static state is counter-evidence; one that agrees supports the
  // finding. With NO observations, record RUNTIME_NOT_OBSERVED as a
  // limitation — never assume the runtime agrees.
  const limitations = [];
  const mine = (runtimeObservations || []).filter((o) => o.listenerId === listenerId);
  if (mine.length === 0) {
    limitations.push('RUNTIME_NOT_OBSERVED: no runtime observation supplied for this listener; the static state is unconfirmed by execution');
  }
  for (const obs of mine) {
    if (obs.observedState && obs.observedState !== origin.state) {
      counterEvidence.push({
        kind: 'RUNTIME_STATIC_DISAGREEMENT', resolved: false,
        detail: `runtime observed state ${obs.observedState} but static analysis says ${origin.state}`,
        location: null, evidence: JSON.stringify(obs),
      });
    } else if (obs.observedState === origin.state) {
      supportingEvidence.push({ kind: 'RUNTIME_CONFIRMS_STATIC', detail: `runtime observation agrees with static state ${origin.state}`, resolution: 'EXACTLY_RESOLVED' });
    }
  }

  findingCounter += 1;
  return {
    id: `finding:${listenerId}#${findingCounter}`,
    listenerId,
    filePath: analysis.filePath,
    originState: origin.state,
    findingState: 'OBSERVED',
    supportingEvidence,
    counterEvidence,
    limitations,
    duplicateOf: null,
    createdAt: new Date().toISOString(),
  };
}

// --- duplicate detection -----------------------------------------------------
// Same listener stable ID + same origin state = the same finding seen twice.
// The first record is canonical; later ones are DUPLICATE and point at it.
function findDuplicates(findings) {
  const byKey = new Map();
  for (const f of findings) {
    const key = `${f.listenerId}|${f.originState}`;
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(f);
  }
  const groups = [];
  for (const [key, list] of byKey.entries()) {
    if (list.length > 1) groups.push({ key, canonical: list[0], duplicates: list.slice(1) });
  }
  return groups;
}

function markDuplicates(findings) {
  const groups = findDuplicates(findings);
  const dupIds = new Map();
  for (const g of groups) {
    for (const d of g.duplicates) dupIds.set(d.id, g.canonical.id);
  }
  return findings.map((f) => (dupIds.has(f.id) ? { ...f, findingState: 'DUPLICATE', duplicateOf: dupIds.get(f.id) } : f));
}

module.exports = {
  STATES, TRANSITIONS, transition, verifyFinding, findCounterEvidence,
  unresolvedCounterEvidence, resolveCounterEvidence, findDuplicates, markDuplicates,
};
