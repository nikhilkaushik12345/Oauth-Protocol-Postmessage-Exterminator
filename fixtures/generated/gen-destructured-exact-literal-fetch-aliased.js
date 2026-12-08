// v12 generated fixture: shape=destructured validation=exact-literal sink=fetch data=aliased
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ origin, data }) => {
  if (origin !== 'https://app.example.com') return;
  const d = data;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(d) });
});
