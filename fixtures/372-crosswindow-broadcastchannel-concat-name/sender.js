// v11 fixture 372: BroadcastChannel name built by '+' concatenation
// from consts — resolved only by the v11 const fixpoint.
const BASE = 'au';
const CH = BASE + 'th';
const bc = new BroadcastChannel(CH);
window.addEventListener('message', (event) => {
  if (event.origin !== window.location.origin) return;
  bc.postMessage({ code: event.data.code });
});
