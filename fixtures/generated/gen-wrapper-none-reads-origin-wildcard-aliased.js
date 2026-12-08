// v12 generated fixture: shape=wrapper validation=none-reads-origin sink=wildcard data=aliased
// Ground truth is the construction parameter, not a hand label.
function registerMessageHandler(fn) {
  window.addEventListener('message', fn);
}
function handleAuth(event) {
  const checkedOrigin = event.origin;
  const d = event.data;
  window.parent.postMessage(d, '*');
}
registerMessageHandler(handleAuth);
