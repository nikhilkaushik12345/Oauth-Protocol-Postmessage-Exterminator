// v12 generated fixture: shape=wrapper validation=partial-startswith sink=innerhtml data=direct
// Ground truth is the construction parameter, not a hand label.
function registerMessageHandler(fn) {
  window.addEventListener('message', fn);
}
function handleAuth(event) {
  if (!event.origin.startsWith('https://app.example')) return;
  document.body.innerHTML = event.data.html;
}
registerMessageHandler(handleAuth);
