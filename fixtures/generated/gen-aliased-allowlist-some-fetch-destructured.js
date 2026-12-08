// v12 generated fixture: shape=aliased validation=allowlist-some sink=fetch data=destructured
// Ground truth is the construction parameter, not a hand label.
const ALLOWED = ['https://app.example.com'];
function onMessage(event) {
  if (!ALLOWED.some((a) => a === event.origin)) return;
  const { token } = event.data;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(token) });
}
window.addEventListener('message', onMessage);
