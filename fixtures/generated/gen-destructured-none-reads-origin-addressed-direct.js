// v12 generated fixture: shape=destructured validation=none-reads-origin sink=addressed data=direct
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ origin, data }) => {
  const checkedOrigin = origin;
  window.parent.postMessage(data, 'https://app.example.com');
});
