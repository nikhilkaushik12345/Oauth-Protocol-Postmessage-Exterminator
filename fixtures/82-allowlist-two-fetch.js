// Fixture: allowlist of two origins, fetch sink, no sender.
const ALLOWED = ['https://app.example.com', 'https://admin.example.com'];
window.addEventListener('message', (event) => {
  if (!ALLOWED.includes(event.origin)) return;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(event.data) });
});
