// v12 generated fixture: shape=aliased validation=indirect-helper sink=innerhtml data=destructured
// Ground truth is the construction parameter, not a hand label.
function isTrustedOrigin(origin) {
  return origin === 'https://app.example.com';
}
function onMessage(event) {
  if (!isTrustedOrigin(event.origin)) return;
  const { html } = event.data;
  document.body.innerHTML = html;
}
window.addEventListener('message', onMessage);
