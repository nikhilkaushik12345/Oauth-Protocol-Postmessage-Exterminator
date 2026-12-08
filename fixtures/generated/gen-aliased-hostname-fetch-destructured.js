// v12 generated fixture: shape=aliased validation=hostname sink=fetch data=destructured
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  const host = new URL(event.origin).hostname;
  if (host !== 'app.example.com') return;
  const { token } = event.data;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(token) });
}
window.addEventListener('message', onMessage);
