// v12 generated fixture: shape=destructured validation=exact-literal sink=addressed data=aliased
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ origin, data }) => {
  if (origin !== 'https://app.example.com') return;
  const d = data;
  window.parent.postMessage(d, 'https://app.example.com');
});
