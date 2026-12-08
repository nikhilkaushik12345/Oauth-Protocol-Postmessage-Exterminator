// v12 generated fixture: shape=onmessage validation=exact-location-origin sink=addressed data=destructured
// Ground truth is the construction parameter, not a hand label.
window.onmessage = (event) => {
  if (event.origin !== window.location.origin) return;
  const { token } = event.data;
  window.parent.postMessage(token, 'https://app.example.com');
};
