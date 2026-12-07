// Data carried through an object property to a sink.
const out = {};
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  out.token = event.data.token;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(out.token) });
});
