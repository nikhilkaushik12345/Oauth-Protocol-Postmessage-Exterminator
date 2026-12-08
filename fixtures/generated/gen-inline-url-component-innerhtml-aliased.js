// v12 generated fixture: shape=inline validation=url-component sink=innerhtml data=aliased
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', (event) => {
  if (new URL(event.origin).protocol !== 'https:') return;
  const d = event.data;
  document.body.innerHTML = d.html;
});
