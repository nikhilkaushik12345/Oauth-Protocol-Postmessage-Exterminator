// v12 generated fixture: shape=inline validation=url-component sink=wildcard data=destructured
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', (event) => {
  if (new URL(event.origin).protocol !== 'https:') return;
  const { token } = event.data;
  window.parent.postMessage(token, '*');
});
