// v12 generated fixture: shape=wrapper validation=exact-location-origin sink=wildcard data=aliased
// Ground truth is the construction parameter, not a hand label.
function registerMessageHandler(fn) {
  window.addEventListener('message', fn);
}
function handleAuth(event) {
  if (event.origin !== window.location.origin) return;
  const d = event.data;
  window.parent.postMessage(d, '*');
}
registerMessageHandler(handleAuth);
