// v12 generated fixture: shape=onmessage validation=none-no-origin sink=addressed data=destructured
// Ground truth is the construction parameter, not a hand label.
window.onmessage = (event) => {
  const { token } = event.data;
  window.parent.postMessage(token, 'https://app.example.com');
};
