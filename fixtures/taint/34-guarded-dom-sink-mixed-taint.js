// Taint fixture 34 (v16): LEAK (dom-sink) — the listener IS exactly
// guarded and the sink reads event.data.code, but the value is MIXED
// with the URL (location.search). The receipt guard does not protect
// the URL half: an attacker crafts the URL and the sink renders it.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.local') return;
  document.body.innerHTML = event.data.code + location.search;
});
