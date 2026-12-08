// v12 generated fixture: shape=wrapper validation=allowlist-includes sink=wildcard data=direct
// Ground truth is the construction parameter, not a hand label.
const ALLOWED = ['https://app.example.com', 'https://partner.example.com'];
function registerMessageHandler(fn) {
  window.addEventListener('message', fn);
}
function handleAuth(event) {
  if (!ALLOWED.includes(event.origin)) return;
  window.parent.postMessage(event.data, '*');
}
registerMessageHandler(handleAuth);
