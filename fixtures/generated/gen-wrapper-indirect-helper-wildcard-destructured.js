// v12 generated fixture: shape=wrapper validation=indirect-helper sink=wildcard data=destructured
// Ground truth is the construction parameter, not a hand label.
function isTrustedOrigin(origin) {
  return origin === 'https://app.example.com';
}
function registerMessageHandler(fn) {
  window.addEventListener('message', fn);
}
function handleAuth(event) {
  if (!isTrustedOrigin(event.origin)) return;
  const { token } = event.data;
  window.parent.postMessage(token, '*');
}
registerMessageHandler(handleAuth);
