import { isTrustedOrigin } from './helpers.js';
window.addEventListener('message', (event) => {
  if (!isTrustedOrigin(event.origin)) return;
  window.parent.postMessage(event.data, 'https://app.example.com');
});
