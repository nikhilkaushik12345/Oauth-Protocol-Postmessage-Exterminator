// v10 fixture 345: BroadcastChannel LEAK.
// A guarded listener posts the code into channel 'auth'; any
// same-origin context on that channel can read it.
const bc = new BroadcastChannel('auth');
window.addEventListener('message', (event) => {
  if (event.origin !== window.location.origin) return;
  bc.postMessage({ code: event.data.code });
});
