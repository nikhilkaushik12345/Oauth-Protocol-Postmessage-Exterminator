// v12 generated fixture: shape=inline validation=indirect-helper sink=wildcard data=destructured
// Ground truth is the construction parameter, not a hand label.
function isTrustedOrigin(origin) {
  return origin === 'https://app.example.com';
}
window.addEventListener('message', (event) => {
  if (!isTrustedOrigin(event.origin)) return;
  const { token } = event.data;
  window.parent.postMessage(token, '*');
});
