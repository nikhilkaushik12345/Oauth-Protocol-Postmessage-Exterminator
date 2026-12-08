// v12 generated fixture: shape=aliased validation=allowlist-has sink=wildcard data=direct
// Ground truth is the construction parameter, not a hand label.
const ALLOWED = new Set(['https://app.example.com']);
function onMessage(event) {
  if (!ALLOWED.has(event.origin)) return;
  window.parent.postMessage(event.data, '*');
}
window.addEventListener('message', onMessage);
