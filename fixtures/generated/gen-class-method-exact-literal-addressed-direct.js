// v12 generated fixture: shape=class-method validation=exact-literal sink=addressed data=direct
// Ground truth is the construction parameter, not a hand label.
class MessageHandler {
  onMessage(event) {
    if (event.origin !== 'https://app.example.com') return;
    window.parent.postMessage(event.data, 'https://app.example.com');
  }
}
const handler = new MessageHandler();
window.addEventListener('message', handler.onMessage);
