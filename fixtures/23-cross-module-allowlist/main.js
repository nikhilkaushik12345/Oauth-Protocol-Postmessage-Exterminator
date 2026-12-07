import { ALLOWED_ORIGINS } from './allowlist.js';
window.addEventListener('message', (event) => {
  if (!ALLOWED_ORIGINS.includes(event.origin)) return;
  window.parent.postMessage(event.data, 'https://app.example.com');
});
