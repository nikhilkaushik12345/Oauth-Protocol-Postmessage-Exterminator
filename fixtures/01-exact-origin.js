// Fixture: exact origin validation guarding a postMessage sink.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  const data = event.data;
  window.parent.postMessage({ ok: true, data }, 'https://app.example.com');
});
