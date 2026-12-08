// v12 generated fixture: shape=inline validation=none-reads-origin sink=innerhtml data=direct
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', (event) => {
  const checkedOrigin = event.origin;
  document.body.innerHTML = event.data.html;
});
