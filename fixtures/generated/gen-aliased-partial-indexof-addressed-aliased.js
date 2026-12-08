// v12 generated fixture: shape=aliased validation=partial-indexof sink=addressed data=aliased
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  if (event.origin.indexOf('https://app.example.com') !== 0) return;
  const d = event.data;
  window.parent.postMessage(d, 'https://app.example.com');
}
window.addEventListener('message', onMessage);
