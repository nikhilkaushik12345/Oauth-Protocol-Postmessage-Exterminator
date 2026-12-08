// v12 generated fixture: shape=wrapper validation=partial-startswith sink=wildcard data=direct
// Ground truth is the construction parameter, not a hand label.
function registerMessageHandler(fn) {
  window.addEventListener('message', fn);
}
function handleAuth(event) {
  if (!event.origin.startsWith('https://app.example')) return;
  window.parent.postMessage(event.data, '*');
}
registerMessageHandler(handleAuth);
