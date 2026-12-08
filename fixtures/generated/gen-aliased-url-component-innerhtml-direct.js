// v12 generated fixture: shape=aliased validation=url-component sink=innerhtml data=direct
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  if (new URL(event.origin).protocol !== 'https:') return;
  document.body.innerHTML = event.data.html;
}
window.addEventListener('message', onMessage);
