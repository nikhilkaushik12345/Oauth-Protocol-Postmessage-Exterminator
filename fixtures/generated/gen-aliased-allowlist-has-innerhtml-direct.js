// v12 generated fixture: shape=aliased validation=allowlist-has sink=innerhtml data=direct
// Ground truth is the construction parameter, not a hand label.
const ALLOWED = new Set(['https://app.example.com']);
function onMessage(event) {
  if (!ALLOWED.has(event.origin)) return;
  document.body.innerHTML = event.data.html;
}
window.addEventListener('message', onMessage);
