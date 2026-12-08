// v12 generated fixture: shape=wrapper validation=allowlist-has sink=fetch data=direct
// Ground truth is the construction parameter, not a hand label.
const ALLOWED = new Set(['https://app.example.com']);
function registerMessageHandler(fn) {
  window.addEventListener('message', fn);
}
function handleAuth(event) {
  if (!ALLOWED.has(event.origin)) return;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(event.data) });
}
registerMessageHandler(handleAuth);
