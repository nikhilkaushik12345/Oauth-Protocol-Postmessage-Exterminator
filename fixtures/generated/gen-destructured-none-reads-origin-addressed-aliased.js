// v12 generated fixture: shape=destructured validation=none-reads-origin sink=addressed data=aliased
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ origin, data }) => {
  const checkedOrigin = origin;
  const d = data;
  window.parent.postMessage(d, 'https://app.example.com');
});
