// v12 generated fixture: shape=aliased validation=regex-unanchored sink=addressed data=direct
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  if (!/app\.example\.com/.test(event.origin)) return;
  window.parent.postMessage(event.data, 'https://app.example.com');
}
window.addEventListener('message', onMessage);
