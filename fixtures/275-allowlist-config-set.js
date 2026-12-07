const CONFIG = { allowed: new Set(['https://app.example.com', 'https://partner.example.com']) };
window.addEventListener('message', (event) => {
  if (!CONFIG.allowed.has(event.origin)) return;
  document.body.innerHTML = event.data.html;
});
