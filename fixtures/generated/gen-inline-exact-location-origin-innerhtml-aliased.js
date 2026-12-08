// v12 generated fixture: shape=inline validation=exact-location-origin sink=innerhtml data=aliased
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', (event) => {
  if (event.origin !== window.location.origin) return;
  const d = event.data;
  document.body.innerHTML = d.html;
});
