// v12 generated fixture: shape=class-method validation=partial-startswith sink=addressed data=direct
// Ground truth is the construction parameter, not a hand label.
class MessageHandler {
  onMessage(event) {
    if (!event.origin.startsWith('https://app.example')) return;
    window.parent.postMessage(event.data, 'https://app.example.com');
  }
}
const handler = new MessageHandler();
window.addEventListener('message', handler.onMessage);
