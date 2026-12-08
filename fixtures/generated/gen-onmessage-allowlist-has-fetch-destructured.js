// v12 generated fixture: shape=onmessage validation=allowlist-has sink=fetch data=destructured
// Ground truth is the construction parameter, not a hand label.
const ALLOWED = new Set(['https://app.example.com']);
window.onmessage = (event) => {
  if (!ALLOWED.has(event.origin)) return;
  const { token } = event.data;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(token) });
};
