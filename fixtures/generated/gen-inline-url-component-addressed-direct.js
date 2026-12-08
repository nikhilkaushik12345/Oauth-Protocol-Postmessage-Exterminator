// v12 generated fixture: shape=inline validation=url-component sink=addressed data=direct
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', (event) => {
  if (new URL(event.origin).protocol !== 'https:') return;
  window.parent.postMessage(event.data, 'https://app.example.com');
});
