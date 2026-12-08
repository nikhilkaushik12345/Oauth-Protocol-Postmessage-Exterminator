// v12 generated fixture: shape=destructured validation=hostname sink=addressed data=destructured
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ origin, data }) => {
  const host = new URL(origin).hostname;
  if (host !== 'app.example.com') return;
  const { token } = data;
  window.parent.postMessage(token, 'https://app.example.com');
});
