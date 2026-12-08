// v12 generated fixture: shape=destructured validation=allowlist-has sink=fetch data=direct
// Ground truth is the construction parameter, not a hand label.
const ALLOWED = new Set(['https://app.example.com']);
window.addEventListener('message', ({ origin, data }) => {
  if (!ALLOWED.has(origin)) return;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(data) });
});
