// Fixture: hostname check AND exact check — exact wins in priority.
window.addEventListener('message', (event) => {
  if (new URL(event.origin).hostname === 'app.example.com' && event.origin === 'https://app.example.com') {
    window.parent.postMessage(event.data, 'https://app.example.com');
  }
});
