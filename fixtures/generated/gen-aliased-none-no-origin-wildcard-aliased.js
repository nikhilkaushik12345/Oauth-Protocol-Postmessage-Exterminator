// v12 generated fixture: shape=aliased validation=none-no-origin sink=wildcard data=aliased
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  const d = event.data;
  window.parent.postMessage(d, '*');
}
window.addEventListener('message', onMessage);
