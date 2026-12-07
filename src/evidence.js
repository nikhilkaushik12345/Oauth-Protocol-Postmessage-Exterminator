'use strict';
// Shared evidence model (Phase 1). Every important result links to evidence.
// Categories: STATIC_SOURCE, AST_STRUCTURE, DATAFLOW, CONTROL_FLOW,
// INTERPROCEDURAL_ANALYSIS, SOURCE_MAP, RUNTIME_OBSERVATION, NETWORK_OBSERVATION,
// FRAME_OBSERVATION, CONFIGURATION, MANUAL_REVIEW, INFERENCE
// Classification: STATIC | RUNTIME | INFERRED | REVIEWED
// Resolution: EXACTLY_RESOLVED | PARTIALLY_RESOLVED | DYNAMICALLY_RESOLVED |
//             UNKNOWN | NOT_OBSERVED | NOT_ANALYZED | INSTRUMENTATION_GAP |
//             SOURCE_MAPPING_FAILED | CONTRADICTORY_EVIDENCE
const { sha256 } = require('./redact');
let counter = 0;
class EvidenceStore {
  constructor({ analysisVersion = '1.0.0', sourceRef = '' } = {}) {
    this.analysisVersion = analysisVersion;
    this.sourceRef = sourceRef;
    this.entities = new Map(); // id -> entity
    this.evidence = []; // evidence records
    this.edges = []; // relationships
  }
  addEntity(entity) {
    if (!entity.id) throw new Error('entity requires id');
    this.entities.set(entity.id, entity);
    return entity;
  }
  addEvidence({ category, entityIds = [], location = null, method = 'STATIC_AST', classification = 'STATIC', resolution = 'EXACTLY_RESOLVED', role = 'supporting', confidence = null, limitations = [], detail = '' }) {
    counter += 1;
    const ev = {
      id: `ev:${sha256(`${this.sourceRef}|${counter}|${category}|${JSON.stringify(entityIds)}`).slice(0, 12)}`,
      category, entityIds, location, method, classification, resolution, role,
      confidence, limitations, detail,
      analysisVersion: this.analysisVersion,
      collectedAt: new Date().toISOString(),
    };
    this.evidence.push(ev);
    return ev;
  }
  addEdge({ type, from, to, evidenceIds = [], classification = 'STATIC', resolution = 'EXACTLY_RESOLVED', detail = '' }) {
    const edge = {
      id: `edge:${sha256(`${type}|${from}|${to}|${detail}`).slice(0, 12)}`,
      type, from, to, evidenceIds, classification, resolution, detail,
      analysisVersion: this.analysisVersion,
      createdAt: new Date().toISOString(),
    };
    this.edges.push(edge);
    return edge;
  }
  toJSON() {
    return {
      analysisVersion: this.analysisVersion,
      sourceRef: this.sourceRef,
      entities: [...this.entities.values()],
      evidence: this.evidence,
      edges: this.edges,
    };
  }
}
module.exports = { EvidenceStore };
