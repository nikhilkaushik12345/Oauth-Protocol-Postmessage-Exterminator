// v12 generated fixture: shape=aliased validation=url-component sink=fetch data=direct
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  if (new URL(event.origin).protocol !== 'https:') return;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(event.data) });
}
window.addEventListener('message', onMessage);
