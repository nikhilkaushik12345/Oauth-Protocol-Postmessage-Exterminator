// Scan fixture: listener with a cross-file allowlist + dynamic import (v6).
import { ALLOWED_ORIGINS } from './config.js';

window.addEventListener('message', (event) => {
  if (!ALLOWED_ORIGINS.includes(event.origin)) return;
  window.__lastMessage = event.data;
});

export async function loadWorker() {
  await import('./worker.js');
}
