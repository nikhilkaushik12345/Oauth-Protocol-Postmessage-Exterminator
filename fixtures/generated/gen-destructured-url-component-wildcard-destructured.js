// v12 generated fixture: shape=destructured validation=url-component sink=wildcard data=destructured
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ origin, data }) => {
  if (new URL(origin).protocol !== 'https:') return;
  const { token } = data;
  window.parent.postMessage(token, '*');
});
