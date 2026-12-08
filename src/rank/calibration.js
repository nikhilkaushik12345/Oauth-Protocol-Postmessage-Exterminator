'use strict';
// v11 — calibration: predicted probabilities vs actual accuracy.
// A classifier that says 0.9 must be right ~90% of the time. This
// module bins predictions by their top-class probability and reports,
// per bin and per class, the mean predicted probability against the
// observed accuracy, plus the expected calibration error (ECE).
// Calibration is a property of the RANKER's probabilities only; it
// never changes a deterministic verdict and never promotes a
// hypothesis to a finding.
//
// predictFn: (features) => ({ state, probs: { class: p } })
// entries: [{ features, state }] (or .label)
function calibrate(predictFn, entries, { bins = 10 } = {}) {
  const buckets = Array.from({ length: bins }, (_, i) => ({
    bin: i, range: [i / bins, (i + 1) / bins], n: 0, correct: 0, meanConfidence: 0,
  }));
  const perClass = {};
  let ece = 0;
  let total = 0;
  for (const e of entries) {
    const truth = e.state || e.label;
    const p = predictFn(e.features);
    const pred = p.state;
    const conf = (p.probs && p.probs[pred] != null) ? p.probs[pred] : 1;
    const ok = pred === truth;
    const b = buckets[Math.min(bins - 1, Math.floor(conf * bins))];
    b.n += 1; b.meanConfidence += conf; if (ok) b.correct += 1;
    perClass[truth] = perClass[truth] || { total: 0, correct: 0, meanConfidence: 0 };
    perClass[truth].total += 1; perClass[truth].meanConfidence += conf;
    if (ok) perClass[truth].correct += 1;
    total += 1;
  }
  for (const b of buckets) {
    b.accuracy = b.n ? b.correct / b.n : null;
    b.meanConfidence = b.n ? b.meanConfidence / b.n : null;
    b.gap = b.accuracy == null ? null : b.meanConfidence - b.accuracy;
    if (b.n) ece += (b.n / total) * Math.abs(b.meanConfidence - b.accuracy);
  }
  for (const c of Object.values(perClass)) {
    c.accuracy = c.total ? c.correct / c.total : 0;
    c.meanConfidence = c.total ? c.meanConfidence / c.total : 0;
    c.gap = c.meanConfidence - c.accuracy;
  }
  const accuracy = total ? buckets.reduce((a, b) => a + b.correct, 0) / total : 0;
  return { bins: buckets, perClass, ece, accuracy, total };
}

function formatCalibrationTable(cal) {
  const lines = ['bin range | n | meanConf | accuracy | gap (conf-acc)'];
  for (const b of cal.bins) {
    if (!b.n) continue;
    lines.push(`${b.range[0].toFixed(1)}-${b.range[1].toFixed(1)} | ${b.n} | ${b.meanConfidence.toFixed(3)} | ${b.accuracy.toFixed(3)} | ${b.gap >= 0 ? '+' : ''}${b.gap.toFixed(3)}`);
  }
  lines.push(`ECE=${cal.ece.toFixed(3)} accuracy=${cal.accuracy.toFixed(3)} n=${cal.total}`);
  return lines.join('\n');
}

module.exports = { calibrate, formatCalibrationTable };
