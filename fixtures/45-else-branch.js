// Fixture: validated branch sinks, else branch fetches (unguarded branch).
window.addEventListener('message', (event) => {
  if (event.origin === 'https://app.example.com') {
    window.parent.postMessage(event.data, 'https://app.example.com');
  } else {
    fetch('/api/log', { method: 'POST', body: 'rejected' });
  }
});
