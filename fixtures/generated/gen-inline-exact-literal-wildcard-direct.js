// v12 generated fixture: shape=inline validation=exact-literal sink=wildcard data=direct
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  window.parent.postMessage(event.data, '*');
});
