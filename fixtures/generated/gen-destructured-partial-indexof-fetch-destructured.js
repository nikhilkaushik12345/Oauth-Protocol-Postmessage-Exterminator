// v12 generated fixture: shape=destructured validation=partial-indexof sink=fetch data=destructured
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ origin, data }) => {
  if (origin.indexOf('https://app.example.com') !== 0) return;
  const { token } = data;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(token) });
});
