// v12 generated fixture: shape=destructured validation=exact-location-origin sink=fetch data=destructured
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ origin, data }) => {
  if (origin !== window.location.origin) return;
  const { token } = data;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(token) });
});
