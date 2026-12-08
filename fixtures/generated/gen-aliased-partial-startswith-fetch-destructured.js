// v12 generated fixture: shape=aliased validation=partial-startswith sink=fetch data=destructured
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  if (!event.origin.startsWith('https://app.example')) return;
  const { token } = event.data;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(token) });
}
window.addEventListener('message', onMessage);
