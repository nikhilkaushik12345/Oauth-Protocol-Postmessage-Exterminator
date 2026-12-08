// v12 generated fixture: shape=aliased validation=partial-startswith sink=innerhtml data=aliased
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  if (!event.origin.startsWith('https://app.example')) return;
  const d = event.data;
  document.body.innerHTML = d.html;
}
window.addEventListener('message', onMessage);
