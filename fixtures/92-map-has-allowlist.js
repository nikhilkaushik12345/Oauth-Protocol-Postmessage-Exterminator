// Map.has allowlist.
const TRUSTED = new Map([['https://app.example.com', true]]);
window.addEventListener('message', (event) => {
  if (!TRUSTED.has(event.origin)) return;
  document.body.innerHTML = event.data.html;
});
