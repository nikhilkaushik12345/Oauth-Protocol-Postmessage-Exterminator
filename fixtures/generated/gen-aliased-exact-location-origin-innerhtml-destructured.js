// v12 generated fixture: shape=aliased validation=exact-location-origin sink=innerhtml data=destructured
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  if (event.origin !== window.location.origin) return;
  const { html } = event.data;
  document.body.innerHTML = html;
}
window.addEventListener('message', onMessage);
