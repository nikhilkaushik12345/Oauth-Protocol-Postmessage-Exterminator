// Fixture: indexOf on the origin string — not a resolved validation.
window.addEventListener('message', (event) => {
  if (event.origin.indexOf('https://app.example.com') === -1) return;
  window.parent.postMessage(event.data, 'https://app.example.com');
});
