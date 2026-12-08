// v12 generated fixture: shape=wrapper validation=partial-startswith sink=innerhtml data=aliased
// Ground truth is the construction parameter, not a hand label.
function registerMessageHandler(fn) {
  window.addEventListener('message', fn);
}
function handleAuth(event) {
  if (!event.origin.startsWith('https://app.example')) return;
  const d = event.data;
  document.body.innerHTML = d.html;
}
registerMessageHandler(handleAuth);
