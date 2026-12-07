'use strict';
// Phase 8 — adaptive research + knowledge.
// generateQuestions derives research questions ONLY from real unresolved
// evidence in a v2 analysis: UNKNOWN states, PARTIALLY_RESOLVED helper
// hops, unguarded operations, uncorrelated (non-static) senders,
// source-mapping / instrumentation failures recorded in evidence, and
// runtime/static disagreement. A fully-resolved analysis yields zero
// questions — nothing is invented to fill the page. No LLM is called;
// every question cites the entities and evidence it came from.
const { shortHash } = require('./redact');

function questionId(text, entities) {
  return `rq:${shortHash(`${text}|${(entities || []).join(',')}`).slice(0, 10)}`;
}

function makeQuestion({ text, reason, relatedEntities, existingEvidence, missingEvidence, suggestedMethods, priority }) {
  return {
    id: questionId(text, relatedEntities),
    text, reason, relatedEntities: relatedEntities || [],
    existingEvidence: existingEvidence || [],
    missingEvidence: missingEvidence || [],
    suggestedMethods: suggestedMethods || [],
    priority, status: 'open',
  };
}

function evidenceIdsFor(analysis, listenerId) {
  return (analysis.evidence || []).filter((e) => (e.entityIds || []).includes(listenerId)).map((e) => e.id);
}

function generateQuestions(analysis, { runtimeObservations = [] } = {}) {
  const questions = [];
  const listeners = analysis.listeners || [];
  const byId = new Map(listeners.map((l) => [l.id, l]));

  for (const origin of analysis.originAnalyses || []) {
    const listener = byId.get(origin.listenerId);
    const evIds = evidenceIdsFor(analysis, origin.listenerId);
    const ops = origin.operations || [];

    if (origin.state === 'UNKNOWN') {
      questions.push(makeQuestion({
        text: `What does the unresolved callback for listener ${origin.listenerId} do with incoming messages?`,
        reason: `Origin state is UNKNOWN: ${origin.reason}`,
        relatedEntities: [origin.listenerId],
        existingEvidence: evIds,
        missingEvidence: ['callback function definition', 'runtime observation of the handler'],
        suggestedMethods: ['resolve the callback through the module graph (src/project.js)', 'runtime observation on a localhost page'],
        priority: 'HIGH',
      }));
      continue; // UNKNOWN subsumes the per-operation questions below.
    }

    if (origin.state === 'NO_ORIGIN_ACCESS_OBSERVED' && ops.length > 0) {
      questions.push(makeQuestion({
        text: `Is event.origin ever checked before the ${ops.map((o) => o.kind).join(', ')} sink(s) in listener ${origin.listenerId}?`,
        reason: `Listener reads event.data but never reads event.origin; ${ops.length} sink(s) run unguarded`,
        relatedEntities: [origin.listenerId],
        existingEvidence: evIds,
        missingEvidence: ['any origin check in the callback or a helper it calls'],
        suggestedMethods: ['re-scan the callback for a helper validation (src/verify.js counter-evidence search)', 'runtime observation of which origins reach the sink'],
        priority: 'HIGH',
      }));
    }

    for (const op of ops) {
      if (op.validationLinked) continue;
      if (origin.state === 'NO_ORIGIN_ACCESS_OBSERVED') continue; // covered by the question above
      const hasValidation = (origin.validations || []).length > 0;
      questions.push(makeQuestion({
        text: hasValidation
          ? `Does the ${op.kind} sink in listener ${origin.listenerId} run before the origin check, and is it therefore unguarded?`
          : `What guards the ${op.kind} sink in listener ${origin.listenerId}, if anything?`,
        reason: hasValidation
          ? `A validation exists (${origin.validations.map((v) => v.kind).join(', ')}) but the ${op.kind} operation is not linked to it`
          : `Origin state ${origin.state} with no validation linked to the ${op.kind} operation`,
        relatedEntities: [origin.listenerId],
        existingEvidence: evIds,
        missingEvidence: ['statement-order proof that the check precedes the sink', 'runtime observation of the sink firing from an untrusted origin'],
        suggestedMethods: ['line-order check in src/verify.js (VALIDATION_AFTER_SINK)', 'runtime observation on a localhost page'],
        priority: 'HIGH',
      }));
    }
  }

  for (const dataflow of analysis.dataflows || []) {
    const evIds = evidenceIdsFor(analysis, dataflow.listenerId);
    for (const step of dataflow.chain || []) {
      if (step.kind === 'helper-call' && step.resolution === 'PARTIALLY_RESOLVED') {
        questions.push(makeQuestion({
          text: `Does event.data actually reach a sink through helper ${step.fn} in listener ${dataflow.listenerId}?`,
          reason: `Dataflow hop through ${step.fn} is PARTIALLY_RESOLVED: ${step.note || 'helper body not analysed'}`,
          relatedEntities: [dataflow.listenerId],
          existingEvidence: evIds,
          missingEvidence: [`body of helper ${step.fn}`, 'sink reachability inside the helper'],
          suggestedMethods: ['cross-file helper resolution (src/project.js)', 'runtime dataflow observation'],
          priority: 'MEDIUM',
        }));
      }
    }
  }

  // Uncorrelated senders: a postMessage whose targetOrigin is not a static
  // value cannot be tied to any receiver-side origin check from this file.
  for (const sender of analysis.senders || []) {
    const cls = sender.targetOrigin && sender.targetOrigin.classification;
    if (cls === 'STATIC') continue;
    questions.push(makeQuestion({
      text: `Which origins can receive the message sent by ${sender.id} (targetOrigin ${cls || 'unknown'})?`,
      reason: `Sender targetOrigin is ${cls || 'unresolved'}; it cannot be correlated with any listener's origin validation from this file alone`,
      relatedEntities: [sender.id],
      existingEvidence: evidenceIdsFor(analysis, sender.id),
      missingEvidence: ['runtime value of the targetOrigin expression', 'the receiving frame and its origin check'],
      suggestedMethods: ['runtime observation of the postMessage call', 'sender/receiver correlation across files (src/project.js)'],
      priority: cls === 'WILDCARD' ? 'HIGH' : 'MEDIUM',
    }));
  }

  // Source-mapping / instrumentation failures recorded in the evidence.
  for (const ev of analysis.evidence || []) {
    if (ev.resolution === 'SOURCE_MAPPING_FAILED' || ev.resolution === 'INSTRUMENTATION_GAP') {
      questions.push(makeQuestion({
        text: `Can the ${ev.category} evidence for ${(ev.entityIds || []).join(', ') || 'this file'} be located in original source, or is its location unmapped?`,
        reason: `Evidence record ${ev.id} has resolution ${ev.resolution}: ${ev.detail || ''}`,
        relatedEntities: ev.entityIds || [],
        existingEvidence: [ev.id],
        missingEvidence: ['valid source map', 'original-source location'],
        suggestedMethods: ['source-map validation (src/sourcemap.js)', 're-fetch the map or analyse the bundle as-is and record locations as unmapped'],
        priority: 'LOW',
      }));
    }
  }

  if (!analysis.parseOk) {
    questions.push(makeQuestion({
      text: `Why does ${analysis.filePath} fail to parse, and can the listener analysis be trusted at all?`,
      reason: `Parse errors: ${(analysis.parseErrors || []).map((e) => e.message).join('; ')}`,
      relatedEntities: [],
      existingEvidence: [],
      missingEvidence: ['a parseable copy of the file'],
      suggestedMethods: ['inspect the parse error location', 're-fetch the source'],
      priority: 'HIGH',
    }));
  }

  // Runtime/static disagreement, only when observations were supplied.
  for (const obs of runtimeObservations || []) {
    const origin = (analysis.originAnalyses || []).find((o) => o.listenerId === obs.listenerId);
    if (origin && obs.observedState && obs.observedState !== origin.state) {
      questions.push(makeQuestion({
        text: `Why does runtime observe state ${obs.observedState} for listener ${obs.listenerId} while static analysis says ${origin.state}?`,
        reason: 'Runtime observation contradicts the static origin state',
        relatedEntities: [obs.listenerId],
        existingEvidence: evidenceIdsFor(analysis, obs.listenerId),
        missingEvidence: ['the runtime trace that produced the observed state', 'the static path that produced the other state'],
        suggestedMethods: ['re-run the runtime observation and capture the trace', 're-run static analysis on the exact served bytes'],
        priority: 'HIGH',
      }));
    }
  }

  // Dedupe by question id (same text + entities = same question).
  const seen = new Map();
  for (const q of questions) if (!seen.has(q.id)) seen.set(q.id, q);
  return [...seen.values()];
}

module.exports = { generateQuestions };
