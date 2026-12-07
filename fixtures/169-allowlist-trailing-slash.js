// Exact string comparison with a trailing slash — EXACT in form, but an
// origin never carries a trailing slash, so this check never passes.
// Recorded as EXACT_ORIGIN_VALIDATION with this limitation in the notes.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com/') return;
  document.body.innerHTML = event.data.html;
});
