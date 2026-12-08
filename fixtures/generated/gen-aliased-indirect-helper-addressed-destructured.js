// v12 generated fixture: shape=aliased validation=indirect-helper sink=addressed data=destructured
// Ground truth is the construction parameter, not a hand label.
function isTrustedOrigin(origin) {
  return origin === 'https://app.example.com';
}
function onMessage(event) {
  if (!isTrustedOrigin(event.origin)) return;
  const { token } = event.data;
  window.parent.postMessage(token, 'https://app.example.com');
}
window.addEventListener('message', onMessage);
