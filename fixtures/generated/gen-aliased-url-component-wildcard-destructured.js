// v12 generated fixture: shape=aliased validation=url-component sink=wildcard data=destructured
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  if (new URL(event.origin).protocol !== 'https:') return;
  const { token } = event.data;
  window.parent.postMessage(token, '*');
}
window.addEventListener('message', onMessage);
