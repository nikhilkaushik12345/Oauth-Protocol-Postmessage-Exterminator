// v12 generated fixture: shape=wrapper validation=allowlist-has sink=addressed data=aliased
// Ground truth is the construction parameter, not a hand label.
const ALLOWED = new Set(['https://app.example.com']);
function registerMessageHandler(fn) {
  window.addEventListener('message', fn);
}
function handleAuth(event) {
  if (!ALLOWED.has(event.origin)) return;
  const d = event.data;
  window.parent.postMessage(d, 'https://app.example.com');
}
registerMessageHandler(handleAuth);
