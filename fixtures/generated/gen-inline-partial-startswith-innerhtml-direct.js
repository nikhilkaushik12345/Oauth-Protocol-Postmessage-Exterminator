// v12 generated fixture: shape=inline validation=partial-startswith sink=innerhtml data=direct
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', (event) => {
  if (!event.origin.startsWith('https://app.example')) return;
  document.body.innerHTML = event.data.html;
});
