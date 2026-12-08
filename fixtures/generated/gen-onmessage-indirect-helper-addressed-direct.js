// v12 generated fixture: shape=onmessage validation=indirect-helper sink=addressed data=direct
// Ground truth is the construction parameter, not a hand label.
function isTrustedOrigin(origin) {
  return origin === 'https://app.example.com';
}
window.onmessage = (event) => {
  if (!isTrustedOrigin(event.origin)) return;
  window.parent.postMessage(event.data, 'https://app.example.com');
};
