// v12 generated fixture: shape=onmessage validation=none-reads-origin sink=addressed data=destructured
// Ground truth is the construction parameter, not a hand label.
window.onmessage = (event) => {
  const checkedOrigin = event.origin;
  const { token } = event.data;
  window.parent.postMessage(token, 'https://app.example.com');
};
