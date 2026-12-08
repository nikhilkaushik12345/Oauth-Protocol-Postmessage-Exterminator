// v11 fixture 372: receiver half — same channel (same concatenation),
// wildcard forward.
const BASE = 'au';
const CH = BASE + 'th';
const bc = new BroadcastChannel(CH);
bc.onmessage = (event) => {
  window.parent.postMessage({ code: event.data.code }, '*');
};
