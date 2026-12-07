// Fixture: KNOWN FALSE-POSITIVE trap - sink runs BEFORE the origin check.
window.addEventListener('message', (event) => {
  window.parent.postMessage(event.data, 'https://app.example.com');
  if (event.origin !== 'https://app.example.com') return;
});
