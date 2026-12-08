// v12 generated fixture: shape=wrapper validation=none-no-origin sink=addressed data=destructured
// Ground truth is the construction parameter, not a hand label.
function registerMessageHandler(fn) {
  window.addEventListener('message', fn);
}
function handleAuth(event) {
  const { token } = event.data;
  window.parent.postMessage(token, 'https://app.example.com');
}
registerMessageHandler(handleAuth);
