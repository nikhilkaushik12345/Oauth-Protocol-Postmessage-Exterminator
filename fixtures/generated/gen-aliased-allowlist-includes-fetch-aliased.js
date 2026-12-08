// v12 generated fixture: shape=aliased validation=allowlist-includes sink=fetch data=aliased
// Ground truth is the construction parameter, not a hand label.
const ALLOWED = ['https://app.example.com', 'https://partner.example.com'];
function onMessage(event) {
  if (!ALLOWED.includes(event.origin)) return;
  const d = event.data;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(d) });
}
window.addEventListener('message', onMessage);
