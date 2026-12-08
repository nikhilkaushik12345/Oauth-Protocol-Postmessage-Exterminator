// v12 generated fixture: shape=wrapper validation=exact-location-origin sink=innerhtml data=direct
// Ground truth is the construction parameter, not a hand label.
function registerMessageHandler(fn) {
  window.addEventListener('message', fn);
}
function handleAuth(event) {
  if (event.origin !== window.location.origin) return;
  document.body.innerHTML = event.data.html;
}
registerMessageHandler(handleAuth);
