// v12 generated fixture: shape=inline validation=none-reads-origin sink=innerhtml data=destructured
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', (event) => {
  const checkedOrigin = event.origin;
  const { html } = event.data;
  document.body.innerHTML = html;
});
