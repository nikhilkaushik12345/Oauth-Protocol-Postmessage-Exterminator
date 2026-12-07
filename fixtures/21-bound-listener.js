// Fixture: bound class-method listener.
class Handler {
  handle(event) {
    if (event.origin !== 'https://app.example.com') return;
    window.parent.postMessage(event.data, 'https://app.example.com');
  }
}
const h = new Handler();
window.addEventListener('message', h.handle.bind(h));
