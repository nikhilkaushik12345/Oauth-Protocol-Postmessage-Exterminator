// v12 generated fixture: shape=aliased validation=partial-startswith sink=addressed data=direct
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  if (!event.origin.startsWith('https://app.example')) return;
  window.parent.postMessage(event.data, 'https://app.example.com');
}
window.addEventListener('message', onMessage);
