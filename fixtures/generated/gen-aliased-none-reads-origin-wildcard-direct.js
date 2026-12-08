// v12 generated fixture: shape=aliased validation=none-reads-origin sink=wildcard data=direct
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  const checkedOrigin = event.origin;
  window.parent.postMessage(event.data, '*');
}
window.addEventListener('message', onMessage);
