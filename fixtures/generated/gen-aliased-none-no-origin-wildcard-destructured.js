// v12 generated fixture: shape=aliased validation=none-no-origin sink=wildcard data=destructured
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  const { token } = event.data;
  window.parent.postMessage(token, '*');
}
window.addEventListener('message', onMessage);
