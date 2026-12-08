// v12 generated fixture: shape=wrapper validation=none-no-origin sink=innerhtml data=destructured
// Ground truth is the construction parameter, not a hand label.
function registerMessageHandler(fn) {
  window.addEventListener('message', fn);
}
function handleAuth(event) {
  const { html } = event.data;
  document.body.innerHTML = html;
}
registerMessageHandler(handleAuth);
