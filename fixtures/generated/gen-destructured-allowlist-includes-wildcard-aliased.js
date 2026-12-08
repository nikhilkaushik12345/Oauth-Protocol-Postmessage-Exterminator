// v12 generated fixture: shape=destructured validation=allowlist-includes sink=wildcard data=aliased
// Ground truth is the construction parameter, not a hand label.
const ALLOWED = ['https://app.example.com', 'https://partner.example.com'];
window.addEventListener('message', ({ origin, data }) => {
  if (!ALLOWED.includes(origin)) return;
  const d = data;
  window.parent.postMessage(d, '*');
});
