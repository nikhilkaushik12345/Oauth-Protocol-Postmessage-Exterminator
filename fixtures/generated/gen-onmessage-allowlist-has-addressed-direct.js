// v12 generated fixture: shape=onmessage validation=allowlist-has sink=addressed data=direct
// Ground truth is the construction parameter, not a hand label.
const ALLOWED = new Set(['https://app.example.com']);
window.onmessage = (event) => {
  if (!ALLOWED.has(event.origin)) return;
  window.parent.postMessage(event.data, 'https://app.example.com');
};
