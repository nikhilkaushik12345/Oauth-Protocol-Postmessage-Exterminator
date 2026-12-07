// Fixture: endsWith check — hostname-style, not full origin.
window.addEventListener('message', (event) => {
  if (!event.origin.endsWith('.example.com')) return;
  window.parent.postMessage(event.data, 'https://app.example.com');
});
