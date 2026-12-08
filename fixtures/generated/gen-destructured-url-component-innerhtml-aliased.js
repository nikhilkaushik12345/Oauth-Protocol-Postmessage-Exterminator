// v12 generated fixture: shape=destructured validation=url-component sink=innerhtml data=aliased
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ origin, data }) => {
  if (new URL(origin).protocol !== 'https:') return;
  const d = data;
  document.body.innerHTML = d.html;
});
