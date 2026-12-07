// Fixture: class-method listener.
class MessageHandler {
  onMessage(event) {
    if (event.origin !== 'https://app.example.com') return;
    window.parent.postMessage(event.data, 'https://app.example.com');
  }
}
const handler = new MessageHandler();
window.addEventListener('message', handler.onMessage);
