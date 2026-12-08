// v12 generated fixture: shape=onmessage validation=exact-literal sink=wildcard data=direct
// Ground truth is the construction parameter, not a hand label.
window.onmessage = (event) => {
  if (event.origin !== 'https://app.example.com') return;
  window.parent.postMessage(event.data, '*');
};
