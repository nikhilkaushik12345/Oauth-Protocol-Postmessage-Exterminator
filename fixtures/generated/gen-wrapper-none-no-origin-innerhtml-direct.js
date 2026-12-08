// v12 generated fixture: shape=wrapper validation=none-no-origin sink=innerhtml data=direct
// Ground truth is the construction parameter, not a hand label.
function registerMessageHandler(fn) {
  window.addEventListener('message', fn);
}
function handleAuth(event) {
  document.body.innerHTML = event.data.html;
}
registerMessageHandler(handleAuth);
