// Allowlist from a config array, two origins.
const TRUSTED = ['https://a.example.com', 'https://b.example.com'];
window.addEventListener('message', (event) => {
  if (!TRUSTED.includes(event.origin)) return;
  document.body.innerHTML = event.data.html;
});
