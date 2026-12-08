// v12 generated fixture: shape=class-method validation=partial-startswith sink=fetch data=direct
// Ground truth is the construction parameter, not a hand label.
class MessageHandler {
  onMessage(event) {
    if (!event.origin.startsWith('https://app.example')) return;
    fetch('/api/apply', { method: 'POST', body: JSON.stringify(event.data) });
  }
}
const handler = new MessageHandler();
window.addEventListener('message', handler.onMessage);
