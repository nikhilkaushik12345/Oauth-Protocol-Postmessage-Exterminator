// Fixture: anchored regex validation on full origin.
window.addEventListener('message', (event) => {
  if (!/^https:\/\/app\.example\.com$/.test(event.origin)) return;
  window.parent.postMessage(event.data, 'https://app.example.com');
});
