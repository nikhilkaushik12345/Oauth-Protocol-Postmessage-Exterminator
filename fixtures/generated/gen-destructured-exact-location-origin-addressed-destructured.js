// v12 generated fixture: shape=destructured validation=exact-location-origin sink=addressed data=destructured
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ origin, data }) => {
  if (origin !== window.location.origin) return;
  const { token } = data;
  window.parent.postMessage(token, 'https://app.example.com');
});
