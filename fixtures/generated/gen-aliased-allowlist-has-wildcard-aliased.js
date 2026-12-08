// v12 generated fixture: shape=aliased validation=allowlist-has sink=wildcard data=aliased
// Ground truth is the construction parameter, not a hand label.
const ALLOWED = new Set(['https://app.example.com']);
function onMessage(event) {
  if (!ALLOWED.has(event.origin)) return;
  const d = event.data;
  window.parent.postMessage(d, '*');
}
window.addEventListener('message', onMessage);
