// v12 generated fixture: shape=aliased validation=partial-startswith sink=innerhtml data=destructured
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  if (!event.origin.startsWith('https://app.example')) return;
  const { html } = event.data;
  document.body.innerHTML = html;
}
window.addEventListener('message', onMessage);
