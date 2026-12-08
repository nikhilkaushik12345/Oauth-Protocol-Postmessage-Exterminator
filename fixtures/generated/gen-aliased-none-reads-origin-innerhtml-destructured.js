// v12 generated fixture: shape=aliased validation=none-reads-origin sink=innerhtml data=destructured
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  const checkedOrigin = event.origin;
  const { html } = event.data;
  document.body.innerHTML = html;
}
window.addEventListener('message', onMessage);
