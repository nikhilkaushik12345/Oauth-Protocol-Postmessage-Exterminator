// v12 generated fixture: shape=destructured validation=url-component sink=fetch data=aliased
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ origin, data }) => {
  if (new URL(origin).protocol !== 'https:') return;
  const d = data;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(d) });
});
