// v12 generated fixture: shape=inline validation=partial-startswith sink=fetch data=aliased
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', (event) => {
  if (!event.origin.startsWith('https://app.example')) return;
  const d = event.data;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(d) });
});
