// v12 generated fixture: shape=wrapper validation=partial-startswith sink=wildcard data=destructured
// Ground truth is the construction parameter, not a hand label.
function registerMessageHandler(fn) {
  window.addEventListener('message', fn);
}
function handleAuth(event) {
  if (!event.origin.startsWith('https://app.example')) return;
  const { token } = event.data;
  window.parent.postMessage(token, '*');
}
registerMessageHandler(handleAuth);
