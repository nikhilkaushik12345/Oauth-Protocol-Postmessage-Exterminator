// v12 generated fixture: shape=aliased validation=regex-unanchored sink=fetch data=direct
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  if (!/app\.example\.com/.test(event.origin)) return;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(event.data) });
}
window.addEventListener('message', onMessage);
