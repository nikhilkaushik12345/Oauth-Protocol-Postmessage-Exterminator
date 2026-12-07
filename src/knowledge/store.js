'use strict';
// Phase 2 — versioned knowledge + human-feedback store.
// Every item: stable ID, category, pattern, supporting evidence IDs,
// originating investigation, status, version, reviewer. Feedback creates
// a proposed update; it never silently changes detection logic.
// Statuses: CONFIRMED | REJECTED | INCONCLUSIVE | NEEDS_MORE_EVIDENCE |
// DUPLICATE | INCORRECT_LOCATION | INCORRECT_DATAFLOW | INCORRECT_VALIDATION_ANALYSIS
const fs = require('fs');
const path = require('path');

const DEFAULT_PATH = path.join(__dirname, '..', '..', 'knowledge', 'knowledge.json');
const SEED = [
  { id: 'K-001', category: 'validation-pattern', pattern: 'Hostname-only check (new URL(origin).hostname) is NOT full-origin validation', evidenceIds: [], status: 'CONFIRMED', version: 1, reviewer: 'benchmark: fixture 06', createdAt: '2026-12-06' },
  { id: 'K-002', category: 'validation-pattern', pattern: 'A validation that runs AFTER the sink does not guard it (guarded=false)', evidenceIds: [], status: 'CONFIRMED', version: 1, reviewer: 'benchmark: fixture 15', createdAt: '2026-12-06' },
  { id: 'K-003', category: 'validation-pattern', pattern: 'Checking event.data.origin is not checking event.origin', evidenceIds: [], status: 'CONFIRMED', version: 1, reviewer: 'benchmark: fixture 16', createdAt: '2026-12-06' },
  { id: 'K-004', category: 'sender-pattern', pattern: 'postMessage with targetOrigin "*" is WILDCARD regardless of any receiver-side check', evidenceIds: [], status: 'CONFIRMED', version: 1, reviewer: 'benchmark: fixture 17', createdAt: '2026-12-06' },
  { id: 'K-005', category: 'validation-pattern', pattern: 'Unanchored regex /app.example.com/ matches attacker subdomains; REGEX, never EXACT', evidenceIds: [], status: 'CONFIRMED', version: 1, reviewer: 'benchmark: fixture 38', createdAt: '2026-12-07' },
  { id: 'K-006', category: 'limitation', pattern: 'Listener code inside eval() strings is statically unresolvable; runtime-only case', evidenceIds: [], status: 'CONFIRMED', version: 1, reviewer: 'benchmark: fixture 36', createdAt: '2026-12-07' },
];

function load(storePath = DEFAULT_PATH) {
  if (!fs.existsSync(storePath)) {
    fs.mkdirSync(path.dirname(storePath), { recursive: true });
    fs.writeFileSync(storePath, JSON.stringify({ version: 1, items: SEED }, null, 2));
  }
  return JSON.parse(fs.readFileSync(storePath, 'utf8'));
}
function save(data, storePath = DEFAULT_PATH) {
  fs.mkdirSync(path.dirname(storePath), { recursive: true });
  fs.writeFileSync(storePath, JSON.stringify(data, null, 2));
  return data;
}
function add(item, storePath = DEFAULT_PATH) {
  const data = load(storePath);
  const id = item.id || `K-${String(data.items.length + 1).padStart(3, '0')}`;
  const entry = { id, category: item.category || 'pattern', pattern: item.pattern, evidenceIds: item.evidenceIds || [], status: item.status || 'NEEDS_MORE_EVIDENCE', version: 1, reviewer: item.reviewer || null, createdAt: new Date().toISOString().slice(0, 10) };
  data.items.push(entry);
  save(data, storePath);
  return entry;
}
function feedback(id, status, reviewer, storePath = DEFAULT_PATH) {
  const data = load(storePath);
  const item = data.items.find((i) => i.id === id);
  if (!item) throw new Error(`unknown knowledge id ${id}`);
  item.status = status;
  item.version += 1;
  item.reviewer = reviewer || item.reviewer;
  item.updatedAt = new Date().toISOString().slice(0, 10);
  save(data, storePath);
  return item;
}
function list(storePath = DEFAULT_PATH) { return load(storePath).items; }

// Human feedback, Phase 8 — proposeFeedback creates an AUDITABLE PROPOSAL
// record; it never changes the item itself and it never changes detection
// logic. Detection logic lives in src/*.js and changes only when a human
// edits code and the benchmark re-runs. A proposal is a request for a
// human reviewer to act on; applying one is a separate, explicit human
// decision (recorded by setting proposal.status = 'APPLIED' with a
// reviewer note), never an automatic side effect of this function.
const FEEDBACK_DECISIONS = ['CONFIRMED', 'REJECTED', 'INCONCLUSIVE', 'NEEDS_MORE_EVIDENCE', 'DUPLICATE', 'INCORRECT_LOCATION', 'INCORRECT_DATAFLOW', 'INCORRECT_VALIDATION_ANALYSIS'];
function proposeFeedback(itemId, decision, reviewer = null, note = null, storePath = DEFAULT_PATH) {
  if (!FEEDBACK_DECISIONS.includes(decision)) throw new Error(`unknown feedback decision ${decision}; allowed: ${FEEDBACK_DECISIONS.join(', ')}`);
  const data = load(storePath);
  const item = data.items.find((i) => i.id === itemId);
  if (!item) throw new Error(`unknown knowledge id ${itemId}`);
  if (!Array.isArray(data.proposals)) data.proposals = [];
  const proposal = {
    id: `P-${String(data.proposals.length + 1).padStart(3, '0')}`,
    itemId, decision, reviewer: reviewer || null, note: note || null,
    status: 'PROPOSED', applied: false,
    createdAt: new Date().toISOString().slice(0, 10),
  };
  data.proposals.push(proposal);
  save(data, storePath);
  // Deliberately no mutation of `item` here: the proposal is recorded,
  // the knowledge item and all detection logic stay exactly as they were.
  return proposal;
}
function listProposals(storePath = DEFAULT_PATH) {
  const data = load(storePath);
  return Array.isArray(data.proposals) ? data.proposals : [];
}

if (require.main === module) {
  const [cmd, a, b] = process.argv.slice(2);
  if (cmd === 'list') console.log(JSON.stringify(list(), null, 2));
  else if (cmd === 'feedback' && a && b) console.log(JSON.stringify(feedback(a, b, 'cli'), null, 2));
  else if (cmd === 'propose' && a && b) console.log(JSON.stringify(proposeFeedback(a, b, 'cli'), null, 2));
  else if (cmd === 'proposals') console.log(JSON.stringify(listProposals(), null, 2));
  else console.log('Usage: node src/knowledge/store.js list | feedback <id> <STATUS> | propose <id> <DECISION> | proposals');
}
module.exports = { load, save, add, feedback, list, proposeFeedback, listProposals, FEEDBACK_DECISIONS, DEFAULT_PATH };
