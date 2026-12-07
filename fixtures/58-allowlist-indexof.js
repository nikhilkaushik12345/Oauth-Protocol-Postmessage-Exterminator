// Fixture: allowlist via indexOf.
const ALLOWED_ORIGINS = ['https://app.example.com', 'https://admin.example.com'];
window.addEventListener('message', (event) => {
  if (ALLOWED_ORIGINS.indexOf(event.origin) === -1) return;
  window.parent.postMessage(event.data, 'https://app.example.com');
});
