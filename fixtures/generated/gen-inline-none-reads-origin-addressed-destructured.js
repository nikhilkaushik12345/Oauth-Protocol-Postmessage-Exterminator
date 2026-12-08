// v12 generated fixture: shape=inline validation=none-reads-origin sink=addressed data=destructured
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', (event) => {
  const checkedOrigin = event.origin;
  const { token } = event.data;
  window.parent.postMessage(token, 'https://app.example.com');
});
