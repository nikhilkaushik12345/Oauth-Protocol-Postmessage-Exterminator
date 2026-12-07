// Data carried through array destructuring to a sink.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  const [first] = event.data.items;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(first) });
});
