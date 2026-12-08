// v10 fixture 346: BroadcastChannel TRAP (different channels).
const bc = new BroadcastChannel('auth');
window.addEventListener('message', (event) => {
  if (event.origin !== window.location.origin) return;
  bc.postMessage({ code: event.data.code });
});
