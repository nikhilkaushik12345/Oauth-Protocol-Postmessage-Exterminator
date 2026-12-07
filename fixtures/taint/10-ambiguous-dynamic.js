// Taint fixture 10: AMBIGUOUS — guarded receipt, code posted to a
// DYNAMIC targetOrigin (variable). Recipient unconfirmed: the analyser
// marks it PARTIALLY_RESOLVED; the human label is leak (review queue).
window.addEventListener('message', (event) => {
  if (event.origin !== window.location.origin) return;
  const code = event.data.code;
  const target = window.__targetOrigin;
  window.parent.postMessage({ code: code }, target);
});
