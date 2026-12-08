// v12 generated fixture: shape=aliased validation=regex-anchored sink=innerhtml data=direct
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  if (!/^https:\/\/app\.example\.com$/.test(event.origin)) return;
  document.body.innerHTML = event.data.html;
}
window.addEventListener('message', onMessage);
