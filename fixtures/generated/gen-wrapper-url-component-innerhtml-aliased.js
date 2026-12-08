// v12 generated fixture: shape=wrapper validation=url-component sink=innerhtml data=aliased
// Ground truth is the construction parameter, not a hand label.
function registerMessageHandler(fn) {
  window.addEventListener('message', fn);
}
function handleAuth(event) {
  if (new URL(event.origin).protocol !== 'https:') return;
  const d = event.data;
  document.body.innerHTML = d.html;
}
registerMessageHandler(handleAuth);
