// v12 generated fixture: shape=wrapper validation=partial-startswith sink=fetch data=aliased
// Ground truth is the construction parameter, not a hand label.
function registerMessageHandler(fn) {
  window.addEventListener('message', fn);
}
function handleAuth(event) {
  if (!event.origin.startsWith('https://app.example')) return;
  const d = event.data;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(d) });
}
registerMessageHandler(handleAuth);
