// v12 generated fixture: shape=inline validation=url-component sink=innerhtml data=destructured
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', (event) => {
  if (new URL(event.origin).protocol !== 'https:') return;
  const { html } = event.data;
  document.body.innerHTML = html;
});
