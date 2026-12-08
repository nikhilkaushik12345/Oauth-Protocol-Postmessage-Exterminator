// v12 generated fixture: shape=inline validation=url-component sink=innerhtml data=direct
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', (event) => {
  if (new URL(event.origin).protocol !== 'https:') return;
  document.body.innerHTML = event.data.html;
});
