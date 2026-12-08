// v12 generated fixture: shape=aliased validation=regex-anchored sink=addressed data=destructured
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  if (!/^https:\/\/app\.example\.com$/.test(event.origin)) return;
  const { token } = event.data;
  window.parent.postMessage(token, 'https://app.example.com');
}
window.addEventListener('message', onMessage);
