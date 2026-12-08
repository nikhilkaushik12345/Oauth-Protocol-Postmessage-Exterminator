// v12 generated fixture: shape=destructured validation=exact-location-origin sink=wildcard data=direct
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ origin, data }) => {
  if (origin !== window.location.origin) return;
  window.parent.postMessage(data, '*');
});
