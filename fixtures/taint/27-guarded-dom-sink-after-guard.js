// Taint fixture 27 (v16): LEAK (dom-sink) — the guard comes AFTER the
// sink, so the sink executes before any origin check. Guard-aware
// classification requires the sink to be validation-linked; this one
// is not.
window.addEventListener('message', (event) => {
  document.body.innerHTML = event.data.code;
  if (event.origin !== 'https://app.example.local') return;
});
