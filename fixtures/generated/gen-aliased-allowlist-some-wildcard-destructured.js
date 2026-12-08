// v12 generated fixture: shape=aliased validation=allowlist-some sink=wildcard data=destructured
// Ground truth is the construction parameter, not a hand label.
const ALLOWED = ['https://app.example.com'];
function onMessage(event) {
  if (!ALLOWED.some((a) => a === event.origin)) return;
  const { token } = event.data;
  window.parent.postMessage(token, '*');
}
window.addEventListener('message', onMessage);
