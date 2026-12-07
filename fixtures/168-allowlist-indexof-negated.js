// Allowlist via indexOf === -1 early return.
const ALLOWED = ['https://app.example.com'];
window.addEventListener('message', (event) => {
  if (ALLOWED.indexOf(event.origin) === -1) return;
  document.body.innerHTML = event.data.html;
});
