// Taint fixture 30 (v16): LEAK (wildcard-send) — the listener IS
// exactly guarded, but the sink is a wildcard postMessage. The guard
// gates receipt, not the recipient: the trusted receipt data is still
// broadcast to any origin. Guard-aware suppression applies to DOM
// sinks only, never to sends.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.local') return;
  window.parent.postMessage({ code: event.data.code }, '*');
});
