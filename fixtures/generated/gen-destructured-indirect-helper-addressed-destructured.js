// v12 generated fixture: shape=destructured validation=indirect-helper sink=addressed data=destructured
// Ground truth is the construction parameter, not a hand label.
function isTrustedOrigin(origin) {
  return origin === 'https://app.example.com';
}
window.addEventListener('message', ({ origin, data }) => {
  if (!isTrustedOrigin(origin)) return;
  const { token } = data;
  window.parent.postMessage(token, 'https://app.example.com');
});
