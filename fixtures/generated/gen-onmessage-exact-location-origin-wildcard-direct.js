// v12 generated fixture: shape=onmessage validation=exact-location-origin sink=wildcard data=direct
// Ground truth is the construction parameter, not a hand label.
window.onmessage = (event) => {
  if (event.origin !== window.location.origin) return;
  window.parent.postMessage(event.data, '*');
};
