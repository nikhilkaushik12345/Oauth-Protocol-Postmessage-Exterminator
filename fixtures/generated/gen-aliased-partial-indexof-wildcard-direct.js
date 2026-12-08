// v12 generated fixture: shape=aliased validation=partial-indexof sink=wildcard data=direct
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  if (event.origin.indexOf('https://app.example.com') !== 0) return;
  window.parent.postMessage(event.data, '*');
}
window.addEventListener('message', onMessage);
