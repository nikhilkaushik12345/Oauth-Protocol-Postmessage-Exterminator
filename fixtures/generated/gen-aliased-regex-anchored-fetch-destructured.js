// v12 generated fixture: shape=aliased validation=regex-anchored sink=fetch data=destructured
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  if (!/^https:\/\/app\.example\.com$/.test(event.origin)) return;
  const { token } = event.data;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(token) });
}
window.addEventListener('message', onMessage);
