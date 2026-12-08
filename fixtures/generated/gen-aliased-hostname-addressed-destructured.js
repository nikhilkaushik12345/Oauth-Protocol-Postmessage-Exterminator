// v12 generated fixture: shape=aliased validation=hostname sink=addressed data=destructured
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  const host = new URL(event.origin).hostname;
  if (host !== 'app.example.com') return;
  const { token } = event.data;
  window.parent.postMessage(token, 'https://app.example.com');
}
window.addEventListener('message', onMessage);
