// v12 generated fixture: shape=inline validation=none-no-origin sink=innerhtml data=aliased
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', (event) => {
  const d = event.data;
  document.body.innerHTML = d.html;
});
