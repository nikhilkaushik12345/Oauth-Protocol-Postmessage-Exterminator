// v12 generated fixture: shape=destructured validation=allowlist-some sink=addressed data=direct
// Ground truth is the construction parameter, not a hand label.
const ALLOWED = ['https://app.example.com'];
window.addEventListener('message', ({ origin, data }) => {
  if (!ALLOWED.some((a) => a === origin)) return;
  window.parent.postMessage(data, 'https://app.example.com');
});
