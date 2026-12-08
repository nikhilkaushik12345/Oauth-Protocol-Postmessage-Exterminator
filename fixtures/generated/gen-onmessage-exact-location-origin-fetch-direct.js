// v12 generated fixture: shape=onmessage validation=exact-location-origin sink=fetch data=direct
// Ground truth is the construction parameter, not a hand label.
window.onmessage = (event) => {
  if (event.origin !== window.location.origin) return;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(event.data) });
};
