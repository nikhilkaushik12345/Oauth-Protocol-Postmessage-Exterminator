// v12 generated fixture: shape=aliased validation=url-component sink=wildcard data=direct
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  if (new URL(event.origin).protocol !== 'https:') return;
  window.parent.postMessage(event.data, '*');
}
window.addEventListener('message', onMessage);
