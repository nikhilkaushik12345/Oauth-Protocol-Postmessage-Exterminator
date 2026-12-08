// Taint fixture 32 (v16): SAFE — exact-origin guard, receipt code
// into eval. Same shape as fixture 26 with the eval DOM sink: the
// guard gates who can deliver the code, so the sink is a guarded-sink
// non-leak.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.local') return;
  eval(event.data.code);
});
