// v12 generated fixture: shape=aliased validation=regex-anchored sink=wildcard data=direct
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  if (!/^https:\/\/app\.example\.com$/.test(event.origin)) return;
  window.parent.postMessage(event.data, '*');
}
window.addEventListener('message', onMessage);
