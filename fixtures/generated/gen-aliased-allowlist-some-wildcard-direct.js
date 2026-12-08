// v12 generated fixture: shape=aliased validation=allowlist-some sink=wildcard data=direct
// Ground truth is the construction parameter, not a hand label.
const ALLOWED = ['https://app.example.com'];
function onMessage(event) {
  if (!ALLOWED.some((a) => a === event.origin)) return;
  window.parent.postMessage(event.data, '*');
}
window.addEventListener('message', onMessage);
