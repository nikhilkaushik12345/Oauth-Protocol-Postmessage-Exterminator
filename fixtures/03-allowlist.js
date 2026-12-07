// Fixture: allowlist validation.
const ALLOWED_ORIGINS = ['https://app.example.com', 'https://admin.example.com'];
window.addEventListener('message', (event) => {
  if (!ALLOWED_ORIGINS.includes(event.origin)) return;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(event.data) });
});
