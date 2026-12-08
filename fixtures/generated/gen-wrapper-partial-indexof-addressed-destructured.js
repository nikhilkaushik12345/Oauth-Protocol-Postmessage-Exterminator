// v12 generated fixture: shape=wrapper validation=partial-indexof sink=addressed data=destructured
// Ground truth is the construction parameter, not a hand label.
function registerMessageHandler(fn) {
  window.addEventListener('message', fn);
}
function handleAuth(event) {
  if (event.origin.indexOf('https://app.example.com') !== 0) return;
  const { token } = event.data;
  window.parent.postMessage(token, 'https://app.example.com');
}
registerMessageHandler(handleAuth);
