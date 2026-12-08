// v12 generated fixture: shape=destructured validation=indirect-helper sink=wildcard data=aliased
// Ground truth is the construction parameter, not a hand label.
function isTrustedOrigin(origin) {
  return origin === 'https://app.example.com';
}
window.addEventListener('message', ({ origin, data }) => {
  if (!isTrustedOrigin(origin)) return;
  const d = data;
  window.parent.postMessage(d, '*');
});
