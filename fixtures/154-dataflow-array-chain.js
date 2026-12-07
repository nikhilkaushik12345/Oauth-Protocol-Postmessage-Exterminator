// Array destructuring from event.data.items, first element to fetch.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  const [first, second] = event.data.items;
  fetch('/api/use', { method: 'POST', body: first });
});
