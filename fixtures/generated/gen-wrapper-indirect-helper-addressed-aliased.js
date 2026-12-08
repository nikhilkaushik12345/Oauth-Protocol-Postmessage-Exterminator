// v12 generated fixture: shape=wrapper validation=indirect-helper sink=addressed data=aliased
// Ground truth is the construction parameter, not a hand label.
function isTrustedOrigin(origin) {
  return origin === 'https://app.example.com';
}
function registerMessageHandler(fn) {
  window.addEventListener('message', fn);
}
function handleAuth(event) {
  if (!isTrustedOrigin(event.origin)) return;
  const d = event.data;
  window.parent.postMessage(d, 'https://app.example.com');
}
registerMessageHandler(handleAuth);
