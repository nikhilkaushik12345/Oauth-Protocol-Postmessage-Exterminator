// v12 generated fixture: shape=aliased validation=hostname sink=fetch data=aliased
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  const host = new URL(event.origin).hostname;
  if (host !== 'app.example.com') return;
  const d = event.data;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(d) });
}
window.addEventListener('message', onMessage);
