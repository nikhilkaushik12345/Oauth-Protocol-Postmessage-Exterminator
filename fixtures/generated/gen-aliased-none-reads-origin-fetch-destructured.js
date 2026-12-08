// v12 generated fixture: shape=aliased validation=none-reads-origin sink=fetch data=destructured
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  const checkedOrigin = event.origin;
  const { token } = event.data;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(token) });
}
window.addEventListener('message', onMessage);
