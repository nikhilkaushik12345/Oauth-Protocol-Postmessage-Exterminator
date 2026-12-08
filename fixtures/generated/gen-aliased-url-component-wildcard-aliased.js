// v12 generated fixture: shape=aliased validation=url-component sink=wildcard data=aliased
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  if (new URL(event.origin).protocol !== 'https:') return;
  const d = event.data;
  window.parent.postMessage(d, '*');
}
window.addEventListener('message', onMessage);
