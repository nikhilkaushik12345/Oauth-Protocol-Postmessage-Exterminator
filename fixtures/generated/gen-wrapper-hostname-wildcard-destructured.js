// v12 generated fixture: shape=wrapper validation=hostname sink=wildcard data=destructured
// Ground truth is the construction parameter, not a hand label.
function registerMessageHandler(fn) {
  window.addEventListener('message', fn);
}
function handleAuth(event) {
  const host = new URL(event.origin).hostname;
  if (host !== 'app.example.com') return;
  const { token } = event.data;
  window.parent.postMessage(token, '*');
}
registerMessageHandler(handleAuth);
