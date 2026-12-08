// v12 generated fixture: shape=onmessage validation=indirect-helper sink=innerhtml data=destructured
// Ground truth is the construction parameter, not a hand label.
function isTrustedOrigin(origin) {
  return origin === 'https://app.example.com';
}
window.onmessage = (event) => {
  if (!isTrustedOrigin(event.origin)) return;
  const { html } = event.data;
  document.body.innerHTML = html;
};
