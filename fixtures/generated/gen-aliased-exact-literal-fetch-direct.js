// v12 generated fixture: shape=aliased validation=exact-literal sink=fetch data=direct
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  if (event.origin !== 'https://app.example.com') return;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(event.data) });
}
window.addEventListener('message', onMessage);
