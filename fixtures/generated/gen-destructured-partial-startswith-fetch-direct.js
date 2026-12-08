// v12 generated fixture: shape=destructured validation=partial-startswith sink=fetch data=direct
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ origin, data }) => {
  if (!origin.startsWith('https://app.example')) return;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(data) });
});
