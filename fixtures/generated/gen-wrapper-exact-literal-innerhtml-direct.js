// v12 generated fixture: shape=wrapper validation=exact-literal sink=innerhtml data=direct
// Ground truth is the construction parameter, not a hand label.
function registerMessageHandler(fn) {
  window.addEventListener('message', fn);
}
function handleAuth(event) {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
}
registerMessageHandler(handleAuth);
