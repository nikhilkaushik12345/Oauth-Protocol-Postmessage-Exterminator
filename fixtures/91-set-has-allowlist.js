// Set.has allowlist with an early-return guard.
const TRUSTED = new Set(['https://app.example.com', 'https://auth.example.com']);
window.addEventListener('message', (event) => {
  if (!TRUSTED.has(event.origin)) return;
  window.parent.postMessage(event.data, 'https://app.example.com');
});
