// v12 generated fixture: shape=inline validation=exact-literal sink=wildcard data=destructured
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  const { token } = event.data;
  window.parent.postMessage(token, '*');
});
