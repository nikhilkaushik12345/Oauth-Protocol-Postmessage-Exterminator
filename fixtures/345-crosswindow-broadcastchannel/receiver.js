// v10 fixture 345: receiver half — same channel, wildcard forward.
const bc = new BroadcastChannel('auth');
bc.onmessage = (event) => {
  window.parent.postMessage({ code: event.data.code }, '*');
};
