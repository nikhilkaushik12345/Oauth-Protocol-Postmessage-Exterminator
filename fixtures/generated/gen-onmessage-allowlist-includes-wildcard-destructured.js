// v12 generated fixture: shape=onmessage validation=allowlist-includes sink=wildcard data=destructured
// Ground truth is the construction parameter, not a hand label.
const ALLOWED = ['https://app.example.com', 'https://partner.example.com'];
window.onmessage = (event) => {
  if (!ALLOWED.includes(event.origin)) return;
  const { token } = event.data;
  window.parent.postMessage(token, '*');
};
