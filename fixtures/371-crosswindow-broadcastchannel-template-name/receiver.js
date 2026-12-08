// v11 fixture 371: receiver half — same channel (template literal),
// wildcard forward.
const NAME = `auth`;
const bc = new BroadcastChannel(NAME);
bc.onmessage = (event) => {
  window.parent.postMessage({ code: event.data.code }, '*');
};
