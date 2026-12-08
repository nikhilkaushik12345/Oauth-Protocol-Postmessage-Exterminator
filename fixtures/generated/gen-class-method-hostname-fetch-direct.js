// v12 generated fixture: shape=class-method validation=hostname sink=fetch data=direct
// Ground truth is the construction parameter, not a hand label.
class MessageHandler {
  onMessage(event) {
    const host = new URL(event.origin).hostname;
    if (host !== 'app.example.com') return;
    fetch('/api/apply', { method: 'POST', body: JSON.stringify(event.data) });
  }
}
const handler = new MessageHandler();
window.addEventListener('message', handler.onMessage);
