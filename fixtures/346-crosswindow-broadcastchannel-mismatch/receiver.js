// v10 fixture 346: receiver half — a DIFFERENT channel, no path.
const bc = new BroadcastChannel('other');
bc.onmessage = (event) => {
  window.parent.postMessage({ code: event.data.code }, '*');
};
