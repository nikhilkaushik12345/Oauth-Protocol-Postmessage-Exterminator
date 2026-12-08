// v12 generated fixture: shape=wrapper validation=hostname sink=addressed data=aliased
// Ground truth is the construction parameter, not a hand label.
function registerMessageHandler(fn) {
  window.addEventListener('message', fn);
}
function handleAuth(event) {
  const host = new URL(event.origin).hostname;
  if (host !== 'app.example.com') return;
  const d = event.data;
  window.parent.postMessage(d, 'https://app.example.com');
}
registerMessageHandler(handleAuth);
