// Fixture: anchored regex with case-insensitive flag.
const re = /^https:\/\/app\.example\.com$/i;
window.addEventListener('message', (event) => {
  if (!re.test(event.origin)) return;
  window.parent.postMessage(event.data, 'https://app.example.com');
});
