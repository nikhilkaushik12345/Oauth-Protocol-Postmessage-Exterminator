// Taint fixture 12: HOSTNAME-ONLY check, token received — LEAK
// (weak-validation-receipt: hostname check is not full-origin validation).
window.addEventListener('message', (event) => {
  if (new URL(event.origin).hostname !== 'app.example.local') return;
  const token = event.data.id_token;
  window.__session = token;
});
