// startsWith('https://app.example') — PARTIAL, prefix only.
window.addEventListener('message', (event) => {
  if (!event.origin.startsWith('https://app.example')) return;
  document.body.innerHTML = event.data.html;
});
