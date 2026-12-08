// v12 generated fixture: shape=destructured validation=none-reads-origin sink=addressed data=destructured
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ origin, data }) => {
  const checkedOrigin = origin;
  const { token } = data;
  window.parent.postMessage(token, 'https://app.example.com');
});
