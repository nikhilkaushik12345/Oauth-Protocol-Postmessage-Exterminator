// v12 generated fixture: shape=aliased validation=partial-startswith sink=innerhtml data=direct
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  if (!event.origin.startsWith('https://app.example')) return;
  document.body.innerHTML = event.data.html;
}
window.addEventListener('message', onMessage);
