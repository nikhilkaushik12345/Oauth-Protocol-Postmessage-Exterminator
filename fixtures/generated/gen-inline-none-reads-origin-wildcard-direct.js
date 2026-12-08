// v12 generated fixture: shape=inline validation=none-reads-origin sink=wildcard data=direct
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', (event) => {
  const checkedOrigin = event.origin;
  window.parent.postMessage(event.data, '*');
});
