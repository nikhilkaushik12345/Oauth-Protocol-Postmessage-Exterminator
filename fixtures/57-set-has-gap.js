// Fixture: Set.has allowlist — NOT yet resolved by the analyser (gap).
const ALLOWED = new Set(['https://app.example.com']);
window.addEventListener('message', (event) => {
  if (!ALLOWED.has(event.origin)) return;
  window.parent.postMessage(event.data, 'https://app.example.com');
});
