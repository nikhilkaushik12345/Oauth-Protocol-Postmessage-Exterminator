// Fixture: origin compared via the URL object.
window.addEventListener('message', (event) => {
  if (new URL(event.origin).origin !== 'https://app.example.com') return;
  window.parent.postMessage(event.data, 'https://app.example.com');
});
