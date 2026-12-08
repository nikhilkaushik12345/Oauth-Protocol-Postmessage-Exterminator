// v12 generated fixture: shape=destructured validation=allowlist-has sink=wildcard data=destructured
// Ground truth is the construction parameter, not a hand label.
const ALLOWED = new Set(['https://app.example.com']);
window.addEventListener('message', ({ origin, data }) => {
  if (!ALLOWED.has(origin)) return;
  const { token } = data;
  window.parent.postMessage(token, '*');
});
