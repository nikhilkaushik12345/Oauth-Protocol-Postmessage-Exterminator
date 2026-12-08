// v12 generated fixture: shape=aliased validation=indirect-helper sink=innerhtml data=direct
// Ground truth is the construction parameter, not a hand label.
function isTrustedOrigin(origin) {
  return origin === 'https://app.example.com';
}
function onMessage(event) {
  if (!isTrustedOrigin(event.origin)) return;
  document.body.innerHTML = event.data.html;
}
window.addEventListener('message', onMessage);
