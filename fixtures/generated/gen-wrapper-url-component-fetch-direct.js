// v12 generated fixture: shape=wrapper validation=url-component sink=fetch data=direct
// Ground truth is the construction parameter, not a hand label.
function registerMessageHandler(fn) {
  window.addEventListener('message', fn);
}
function handleAuth(event) {
  if (new URL(event.origin).protocol !== 'https:') return;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(event.data) });
}
registerMessageHandler(handleAuth);
