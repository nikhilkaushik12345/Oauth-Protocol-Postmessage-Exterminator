// v12 generated fixture: shape=aliased validation=partial-indexof sink=wildcard data=destructured
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  if (event.origin.indexOf('https://app.example.com') !== 0) return;
  const { token } = event.data;
  window.parent.postMessage(token, '*');
}
window.addEventListener('message', onMessage);
