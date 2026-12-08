// v12 generated fixture: shape=wrapper validation=none-reads-origin sink=wildcard data=direct
// Ground truth is the construction parameter, not a hand label.
function registerMessageHandler(fn) {
  window.addEventListener('message', fn);
}
function handleAuth(event) {
  const checkedOrigin = event.origin;
  window.parent.postMessage(event.data, '*');
}
registerMessageHandler(handleAuth);
