// v12 generated fixture: shape=aliased validation=regex-unanchored sink=innerhtml data=destructured
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  if (!/app\.example\.com/.test(event.origin)) return;
  const { html } = event.data;
  document.body.innerHTML = html;
}
window.addEventListener('message', onMessage);
