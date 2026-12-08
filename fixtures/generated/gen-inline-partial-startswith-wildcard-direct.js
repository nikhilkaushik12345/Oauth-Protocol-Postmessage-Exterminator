// v12 generated fixture: shape=inline validation=partial-startswith sink=wildcard data=direct
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', (event) => {
  if (!event.origin.startsWith('https://app.example')) return;
  window.parent.postMessage(event.data, '*');
});
