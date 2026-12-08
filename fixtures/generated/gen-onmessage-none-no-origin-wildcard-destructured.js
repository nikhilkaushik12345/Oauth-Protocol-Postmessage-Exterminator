// v12 generated fixture: shape=onmessage validation=none-no-origin sink=wildcard data=destructured
// Ground truth is the construction parameter, not a hand label.
window.onmessage = (event) => {
  const { token } = event.data;
  window.parent.postMessage(token, '*');
};
