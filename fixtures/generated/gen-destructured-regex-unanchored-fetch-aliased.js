// v12 generated fixture: shape=destructured validation=regex-unanchored sink=fetch data=aliased
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ origin, data }) => {
  if (!/app\.example\.com/.test(origin)) return;
  const d = data;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(d) });
});
