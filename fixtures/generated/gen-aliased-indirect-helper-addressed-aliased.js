// v12 generated fixture: shape=aliased validation=indirect-helper sink=addressed data=aliased
// Ground truth is the construction parameter, not a hand label.
function isTrustedOrigin(origin) {
  return origin === 'https://app.example.com';
}
function onMessage(event) {
  if (!isTrustedOrigin(event.origin)) return;
  const d = event.data;
  window.parent.postMessage(d, 'https://app.example.com');
}
window.addEventListener('message', onMessage);
