// v12 generated fixture: shape=aliased validation=none-no-origin sink=addressed data=direct
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  window.parent.postMessage(event.data, 'https://app.example.com');
}
window.addEventListener('message', onMessage);
