// v12 generated fixture: shape=inline validation=partial-startswith sink=fetch data=destructured
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', (event) => {
  if (!event.origin.startsWith('https://app.example')) return;
  const { token } = event.data;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(token) });
});
