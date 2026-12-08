// v10 fixture 347: BroadcastChannel TRAP (guarded receiver).
// The receiver validates origin exactly and forwards addressed — the
// chain is blocked, not a leak.
const bc = new BroadcastChannel('auth');
window.addEventListener('message', (event) => {
  if (event.origin !== window.location.origin) return;
  bc.postMessage({ code: event.data.code });
});
