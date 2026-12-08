// v12 generated fixture: shape=onmessage validation=exact-location-origin sink=wildcard data=destructured
// Ground truth is the construction parameter, not a hand label.
window.onmessage = (event) => {
  if (event.origin !== window.location.origin) return;
  const { token } = event.data;
  window.parent.postMessage(token, '*');
};
