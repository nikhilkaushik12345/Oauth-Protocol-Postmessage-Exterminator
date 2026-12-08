// v12 generated fixture: shape=onmessage validation=exact-literal sink=addressed data=aliased
// Ground truth is the construction parameter, not a hand label.
window.onmessage = (event) => {
  if (event.origin !== 'https://app.example.com') return;
  const d = event.data;
  window.parent.postMessage(d, 'https://app.example.com');
};
