// v12 generated fixture: shape=inline validation=indirect-helper sink=addressed data=direct
// Ground truth is the construction parameter, not a hand label.
function isTrustedOrigin(origin) {
  return origin === 'https://app.example.com';
}
window.addEventListener('message', (event) => {
  if (!isTrustedOrigin(event.origin)) return;
  window.parent.postMessage(event.data, 'https://app.example.com');
});
