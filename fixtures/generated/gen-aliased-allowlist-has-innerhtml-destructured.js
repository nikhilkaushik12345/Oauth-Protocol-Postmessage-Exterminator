// v12 generated fixture: shape=aliased validation=allowlist-has sink=innerhtml data=destructured
// Ground truth is the construction parameter, not a hand label.
const ALLOWED = new Set(['https://app.example.com']);
function onMessage(event) {
  if (!ALLOWED.has(event.origin)) return;
  const { html } = event.data;
  document.body.innerHTML = html;
}
window.addEventListener('message', onMessage);
