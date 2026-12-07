// Fixture: hostname-only validation (not full origin).
window.addEventListener('message', (event) => {
  const host = new URL(event.origin).hostname;
  if (host !== 'app.example.com') return;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(event.data) });
});
