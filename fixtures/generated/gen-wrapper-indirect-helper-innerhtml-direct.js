// v12 generated fixture: shape=wrapper validation=indirect-helper sink=innerhtml data=direct
// Ground truth is the construction parameter, not a hand label.
function isTrustedOrigin(origin) {
  return origin === 'https://app.example.com';
}
function registerMessageHandler(fn) {
  window.addEventListener('message', fn);
}
function handleAuth(event) {
  if (!isTrustedOrigin(event.origin)) return;
  document.body.innerHTML = event.data.html;
}
registerMessageHandler(handleAuth);
