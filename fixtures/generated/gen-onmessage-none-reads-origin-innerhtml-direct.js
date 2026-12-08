// v12 generated fixture: shape=onmessage validation=none-reads-origin sink=innerhtml data=direct
// Ground truth is the construction parameter, not a hand label.
window.onmessage = (event) => {
  const checkedOrigin = event.origin;
  document.body.innerHTML = event.data.html;
};
