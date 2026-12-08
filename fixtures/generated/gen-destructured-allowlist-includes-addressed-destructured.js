// v12 generated fixture: shape=destructured validation=allowlist-includes sink=addressed data=destructured
// Ground truth is the construction parameter, not a hand label.
const ALLOWED = ['https://app.example.com', 'https://partner.example.com'];
window.addEventListener('message', ({ origin, data }) => {
  if (!ALLOWED.includes(origin)) return;
  const { token } = data;
  window.parent.postMessage(token, 'https://app.example.com');
});
