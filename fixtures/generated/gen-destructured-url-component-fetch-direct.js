// v12 generated fixture: shape=destructured validation=url-component sink=fetch data=direct
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ origin, data }) => {
  if (new URL(origin).protocol !== 'https:') return;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(data) });
});
