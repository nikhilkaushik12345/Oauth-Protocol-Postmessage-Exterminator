// v12 generated fixture: shape=aliased validation=none-no-origin sink=wildcard data=direct
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  window.parent.postMessage(event.data, '*');
}
window.addEventListener('message', onMessage);
