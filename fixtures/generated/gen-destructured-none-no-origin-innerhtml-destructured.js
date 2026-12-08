// v12 generated fixture: shape=destructured validation=none-no-origin sink=innerhtml data=destructured
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ data }) => {
  const { html } = data;
  document.body.innerHTML = html;
});
