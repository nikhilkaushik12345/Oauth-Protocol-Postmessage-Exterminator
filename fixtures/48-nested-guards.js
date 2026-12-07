// Fixture: nested guards — origin exact AND data.type check.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  if (event.data && event.data.type === 'auth') {
    window.parent.postMessage(event.data, 'https://app.example.com');
  }
});
