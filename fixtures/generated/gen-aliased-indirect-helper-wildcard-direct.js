// v12 generated fixture: shape=aliased validation=indirect-helper sink=wildcard data=direct
// Ground truth is the construction parameter, not a hand label.
function isTrustedOrigin(origin) {
  return origin === 'https://app.example.com';
}
function onMessage(event) {
  if (!isTrustedOrigin(event.origin)) return;
  window.parent.postMessage(event.data, '*');
}
window.addEventListener('message', onMessage);
