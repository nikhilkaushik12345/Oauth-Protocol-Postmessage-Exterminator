// Fixture: listener removes itself after one message.
function handler(event) {
  if (event.origin !== 'https://app.example.com') return;
  window.parent.postMessage(event.data, 'https://app.example.com');
  window.removeEventListener('message', handler);
}
window.addEventListener('message', handler);
