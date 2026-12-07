// Allowlist as a Set constructed inline.
const TRUSTED = new Set(['https://app.example.com']);
window.addEventListener('message', (event) => {
  if (!TRUSTED.has(event.origin)) return;
  document.body.innerHTML = event.data.html;
});
