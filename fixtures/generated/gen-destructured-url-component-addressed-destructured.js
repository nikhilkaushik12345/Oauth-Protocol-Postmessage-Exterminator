// v12 generated fixture: shape=destructured validation=url-component sink=addressed data=destructured
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ origin, data }) => {
  if (new URL(origin).protocol !== 'https:') return;
  const { token } = data;
  window.parent.postMessage(token, 'https://app.example.com');
});
