// v12 generated fixture: shape=wrapper validation=regex-unanchored sink=addressed data=destructured
// Ground truth is the construction parameter, not a hand label.
function registerMessageHandler(fn) {
  window.addEventListener('message', fn);
}
function handleAuth(event) {
  if (!/app\.example\.com/.test(event.origin)) return;
  const { token } = event.data;
  window.parent.postMessage(token, 'https://app.example.com');
}
registerMessageHandler(handleAuth);
