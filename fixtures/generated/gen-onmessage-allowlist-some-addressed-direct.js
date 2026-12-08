// v12 generated fixture: shape=onmessage validation=allowlist-some sink=addressed data=direct
// Ground truth is the construction parameter, not a hand label.
const ALLOWED = ['https://app.example.com'];
window.onmessage = (event) => {
  if (!ALLOWED.some((a) => a === event.origin)) return;
  window.parent.postMessage(event.data, 'https://app.example.com');
};
