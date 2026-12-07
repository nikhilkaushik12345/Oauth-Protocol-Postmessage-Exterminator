// Fixture: unanchored regex - matches a substring, not the full origin.
window.addEventListener('message', (event) => {
  if (!/example\.com/.test(event.origin)) return;
  window.parent.postMessage(event.data, 'https://app.example.com');
});
