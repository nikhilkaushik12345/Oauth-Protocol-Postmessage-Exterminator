// v12 generated fixture: shape=onmessage validation=exact-location-origin sink=addressed data=aliased
// Ground truth is the construction parameter, not a hand label.
window.onmessage = (event) => {
  if (event.origin !== window.location.origin) return;
  const d = event.data;
  window.parent.postMessage(d, 'https://app.example.com');
};
