// v12 generated fixture: shape=destructured validation=allowlist-some sink=addressed data=destructured
// Ground truth is the construction parameter, not a hand label.
const ALLOWED = ['https://app.example.com'];
window.addEventListener('message', ({ origin, data }) => {
  if (!ALLOWED.some((a) => a === origin)) return;
  const { token } = data;
  window.parent.postMessage(token, 'https://app.example.com');
});
