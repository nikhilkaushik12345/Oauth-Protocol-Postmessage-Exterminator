// v12 generated fixture: shape=onmessage validation=exact-literal sink=wildcard data=destructured
// Ground truth is the construction parameter, not a hand label.
window.onmessage = (event) => {
  if (event.origin !== 'https://app.example.com') return;
  const { token } = event.data;
  window.parent.postMessage(token, '*');
};
