// v12 generated fixture: shape=aliased validation=none-no-origin sink=innerhtml data=direct
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  document.body.innerHTML = event.data.html;
}
window.addEventListener('message', onMessage);
