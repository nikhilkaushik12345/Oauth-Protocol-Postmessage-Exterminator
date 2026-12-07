// Allowlist via Array.find with an exact-comparison predicate (v5).
const ALLOWED = ['https://app.example.com'];
window.addEventListener('message', (event) => {
  if (!ALLOWED.find((o) => o === event.origin)) return;
  document.body.innerHTML = event.data.html;
});
