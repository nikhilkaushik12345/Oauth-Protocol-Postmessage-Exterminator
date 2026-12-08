// v12 generated fixture: shape=aliased validation=none-reads-origin sink=wildcard data=destructured
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  const checkedOrigin = event.origin;
  const { token } = event.data;
  window.parent.postMessage(token, '*');
}
window.addEventListener('message', onMessage);
