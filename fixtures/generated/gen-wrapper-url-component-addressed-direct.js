// v12 generated fixture: shape=wrapper validation=url-component sink=addressed data=direct
// Ground truth is the construction parameter, not a hand label.
function registerMessageHandler(fn) {
  window.addEventListener('message', fn);
}
function handleAuth(event) {
  if (new URL(event.origin).protocol !== 'https:') return;
  window.parent.postMessage(event.data, 'https://app.example.com');
}
registerMessageHandler(handleAuth);
