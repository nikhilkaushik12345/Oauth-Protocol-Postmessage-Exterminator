// Allowlist exists, but the sink runs before the check.
const ALLOWED = ['https://app.example.com'];
window.addEventListener('message', (event) => {
  document.body.innerHTML = event.data.html;
  if (!ALLOWED.includes(event.origin)) return;
  window.parent.postMessage(event.data, 'https://app.example.com');
});
