// Exact string comparison including :443 — EXACT in form, but an origin
// never includes the default port, so this check never passes.
window.addEventListener('message', (event) => {
  if (event.origin === 'https://app.example.com:443') return;
  document.body.innerHTML = event.data.html;
});
