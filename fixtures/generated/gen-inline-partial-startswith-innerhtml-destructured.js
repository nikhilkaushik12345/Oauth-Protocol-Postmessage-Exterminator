// v12 generated fixture: shape=inline validation=partial-startswith sink=innerhtml data=destructured
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', (event) => {
  if (!event.origin.startsWith('https://app.example')) return;
  const { html } = event.data;
  document.body.innerHTML = html;
});
