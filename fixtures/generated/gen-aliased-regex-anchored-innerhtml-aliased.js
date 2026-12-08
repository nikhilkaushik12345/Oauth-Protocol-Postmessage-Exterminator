// v12 generated fixture: shape=aliased validation=regex-anchored sink=innerhtml data=aliased
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  if (!/^https:\/\/app\.example\.com$/.test(event.origin)) return;
  const d = event.data;
  document.body.innerHTML = d.html;
}
window.addEventListener('message', onMessage);
