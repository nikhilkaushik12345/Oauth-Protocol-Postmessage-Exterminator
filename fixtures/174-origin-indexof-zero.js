// indexOf('https://app.example.com') === 0 — prefix check, PARTIAL (v5).
window.addEventListener('message', (event) => {
  if (event.origin.indexOf('https://app.example.com') !== 0) return;
  document.body.innerHTML = event.data.html;
});
