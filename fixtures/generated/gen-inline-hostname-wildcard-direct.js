// v12 generated fixture: shape=inline validation=hostname sink=wildcard data=direct
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', (event) => {
  const host = new URL(event.origin).hostname;
  if (host !== 'app.example.com') return;
  window.parent.postMessage(event.data, '*');
});
