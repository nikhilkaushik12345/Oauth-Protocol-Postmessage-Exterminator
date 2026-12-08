// v12 generated fixture: shape=inline validation=exact-literal sink=fetch data=aliased
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  const d = event.data;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(d) });
});
