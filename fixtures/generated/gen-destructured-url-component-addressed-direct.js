// v12 generated fixture: shape=destructured validation=url-component sink=addressed data=direct
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ origin, data }) => {
  if (new URL(origin).protocol !== 'https:') return;
  window.parent.postMessage(data, 'https://app.example.com');
});
