// v12 generated fixture: shape=destructured validation=exact-location-origin sink=innerhtml data=direct
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ origin, data }) => {
  if (origin !== window.location.origin) return;
  document.body.innerHTML = data.html;
});
