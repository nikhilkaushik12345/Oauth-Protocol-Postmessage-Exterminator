// v12 generated fixture: shape=aliased validation=partial-startswith sink=wildcard data=direct
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  if (!event.origin.startsWith('https://app.example')) return;
  window.parent.postMessage(event.data, '*');
}
window.addEventListener('message', onMessage);
