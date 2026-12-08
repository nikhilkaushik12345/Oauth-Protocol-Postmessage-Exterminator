// v12 generated fixture: shape=aliased validation=exact-literal sink=addressed data=aliased
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  if (event.origin !== 'https://app.example.com') return;
  const d = event.data;
  window.parent.postMessage(d, 'https://app.example.com');
}
window.addEventListener('message', onMessage);
