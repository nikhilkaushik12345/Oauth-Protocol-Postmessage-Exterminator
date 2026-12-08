// v12 generated fixture: shape=destructured validation=none-no-origin sink=wildcard data=destructured
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ data }) => {
  const { token } = data;
  window.parent.postMessage(token, '*');
});
