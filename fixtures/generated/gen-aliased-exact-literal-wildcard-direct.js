// v12 generated fixture: shape=aliased validation=exact-literal sink=wildcard data=direct
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  if (event.origin !== 'https://app.example.com') return;
  window.parent.postMessage(event.data, '*');
}
window.addEventListener('message', onMessage);
