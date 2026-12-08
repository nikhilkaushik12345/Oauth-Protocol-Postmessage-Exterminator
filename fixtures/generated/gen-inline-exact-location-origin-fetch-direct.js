// v12 generated fixture: shape=inline validation=exact-location-origin sink=fetch data=direct
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', (event) => {
  if (event.origin !== window.location.origin) return;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(event.data) });
});
