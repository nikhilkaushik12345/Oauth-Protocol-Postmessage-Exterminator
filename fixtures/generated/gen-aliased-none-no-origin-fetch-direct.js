// v12 generated fixture: shape=aliased validation=none-no-origin sink=fetch data=direct
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(event.data) });
}
window.addEventListener('message', onMessage);
