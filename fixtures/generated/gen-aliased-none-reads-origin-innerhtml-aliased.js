// v12 generated fixture: shape=aliased validation=none-reads-origin sink=innerhtml data=aliased
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  const checkedOrigin = event.origin;
  const d = event.data;
  document.body.innerHTML = d.html;
}
window.addEventListener('message', onMessage);
