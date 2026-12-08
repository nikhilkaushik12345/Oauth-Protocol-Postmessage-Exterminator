// v12 generated fixture: shape=aliased validation=regex-unanchored sink=fetch data=aliased
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  if (!/app\.example\.com/.test(event.origin)) return;
  const d = event.data;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(d) });
}
window.addEventListener('message', onMessage);
