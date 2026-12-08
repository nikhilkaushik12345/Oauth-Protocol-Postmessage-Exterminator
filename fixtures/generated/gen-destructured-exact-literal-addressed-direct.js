// v12 generated fixture: shape=destructured validation=exact-literal sink=addressed data=direct
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ origin, data }) => {
  if (origin !== 'https://app.example.com') return;
  window.parent.postMessage(data, 'https://app.example.com');
});
