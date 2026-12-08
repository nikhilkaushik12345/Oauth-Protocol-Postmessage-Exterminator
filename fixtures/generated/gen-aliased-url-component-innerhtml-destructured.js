// v12 generated fixture: shape=aliased validation=url-component sink=innerhtml data=destructured
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  if (new URL(event.origin).protocol !== 'https:') return;
  const { html } = event.data;
  document.body.innerHTML = html;
}
window.addEventListener('message', onMessage);
