// v12 generated fixture: shape=inline validation=url-component sink=addressed data=aliased
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', (event) => {
  if (new URL(event.origin).protocol !== 'https:') return;
  const d = event.data;
  window.parent.postMessage(d, 'https://app.example.com');
});
