// v12 generated fixture: shape=destructured validation=allowlist-some sink=fetch data=destructured
// Ground truth is the construction parameter, not a hand label.
const ALLOWED = ['https://app.example.com'];
window.addEventListener('message', ({ origin, data }) => {
  if (!ALLOWED.some((a) => a === origin)) return;
  const { token } = data;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(token) });
});
