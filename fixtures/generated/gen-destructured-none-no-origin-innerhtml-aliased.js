// v12 generated fixture: shape=destructured validation=none-no-origin sink=innerhtml data=aliased
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ data }) => {
  const d = data;
  document.body.innerHTML = d.html;
});
