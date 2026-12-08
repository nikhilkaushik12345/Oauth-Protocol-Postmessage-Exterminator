// v12 generated fixture: shape=inline validation=allowlist-some sink=addressed data=aliased
// Ground truth is the construction parameter, not a hand label.
const ALLOWED = ['https://app.example.com'];
window.addEventListener('message', (event) => {
  if (!ALLOWED.some((a) => a === event.origin)) return;
  const d = event.data;
  window.parent.postMessage(d, 'https://app.example.com');
});
