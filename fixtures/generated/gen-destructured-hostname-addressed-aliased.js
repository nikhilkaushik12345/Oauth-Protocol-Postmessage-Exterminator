// v12 generated fixture: shape=destructured validation=hostname sink=addressed data=aliased
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ origin, data }) => {
  const host = new URL(origin).hostname;
  if (host !== 'app.example.com') return;
  const d = data;
  window.parent.postMessage(d, 'https://app.example.com');
});
