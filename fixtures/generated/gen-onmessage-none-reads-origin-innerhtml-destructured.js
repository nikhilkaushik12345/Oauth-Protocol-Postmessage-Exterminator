// v12 generated fixture: shape=onmessage validation=none-reads-origin sink=innerhtml data=destructured
// Ground truth is the construction parameter, not a hand label.
window.onmessage = (event) => {
  const checkedOrigin = event.origin;
  const { html } = event.data;
  document.body.innerHTML = html;
};
