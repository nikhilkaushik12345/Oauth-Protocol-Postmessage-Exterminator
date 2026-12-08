// v12 generated fixture: shape=inline validation=none-reads-origin sink=addressed data=aliased
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', (event) => {
  const checkedOrigin = event.origin;
  const d = event.data;
  window.parent.postMessage(d, 'https://app.example.com');
});
