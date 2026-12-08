// v12 generated fixture: shape=inline validation=exact-location-origin sink=wildcard data=direct
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', (event) => {
  if (event.origin !== window.location.origin) return;
  window.parent.postMessage(event.data, '*');
});
