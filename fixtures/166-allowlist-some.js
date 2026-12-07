// Allowlist via Array.some with an exact-comparison predicate (v5).
const ALLOWED = ['https://app.example.com'];
window.addEventListener('message', (event) => {
  if (!ALLOWED.some((o) => o === event.origin)) return;
  document.body.innerHTML = event.data.html;
});
