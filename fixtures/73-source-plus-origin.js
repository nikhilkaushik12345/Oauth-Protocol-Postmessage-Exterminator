// Fixture: event.source check plus exact origin check.
window.addEventListener('message', (event) => {
  if (event.source !== window.parent) return;
  if (event.origin !== 'https://app.example.com') return;
  window.parent.postMessage(event.data, 'https://app.example.com');
});
