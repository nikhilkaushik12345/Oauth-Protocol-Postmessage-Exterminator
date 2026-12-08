// v12 generated fixture: shape=inline validation=none-no-origin sink=wildcard data=destructured
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', (event) => {
  const { token } = event.data;
  window.parent.postMessage(token, '*');
});
