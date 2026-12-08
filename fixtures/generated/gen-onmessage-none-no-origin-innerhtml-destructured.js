// v12 generated fixture: shape=onmessage validation=none-no-origin sink=innerhtml data=destructured
// Ground truth is the construction parameter, not a hand label.
window.onmessage = (event) => {
  const { html } = event.data;
  document.body.innerHTML = html;
};
