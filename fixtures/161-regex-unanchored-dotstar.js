// Unanchored dot-star regex — REGEX, never EXACT.
window.addEventListener('message', (event) => {
  if (!/.*app\.example\.com.*/.test(event.origin)) return;
  document.body.innerHTML = event.data.html;
});
