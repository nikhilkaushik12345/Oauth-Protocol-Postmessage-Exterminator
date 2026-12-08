// v12 generated fixture: shape=wrapper validation=partial-indexof sink=innerhtml data=destructured
// Ground truth is the construction parameter, not a hand label.
function registerMessageHandler(fn) {
  window.addEventListener('message', fn);
}
function handleAuth(event) {
  if (event.origin.indexOf('https://app.example.com') !== 0) return;
  const { html } = event.data;
  document.body.innerHTML = html;
}
registerMessageHandler(handleAuth);
