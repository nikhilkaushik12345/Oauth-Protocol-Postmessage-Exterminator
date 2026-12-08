// v12 generated fixture: shape=destructured validation=none-reads-origin sink=innerhtml data=destructured
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ origin, data }) => {
  const checkedOrigin = origin;
  const { html } = data;
  document.body.innerHTML = html;
});
