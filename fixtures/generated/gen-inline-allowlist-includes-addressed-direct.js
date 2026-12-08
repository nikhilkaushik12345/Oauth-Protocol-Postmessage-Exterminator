// v12 generated fixture: shape=inline validation=allowlist-includes sink=addressed data=direct
// Ground truth is the construction parameter, not a hand label.
const ALLOWED = ['https://app.example.com', 'https://partner.example.com'];
window.addEventListener('message', (event) => {
  if (!ALLOWED.includes(event.origin)) return;
  window.parent.postMessage(event.data, 'https://app.example.com');
});
