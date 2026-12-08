// v12 generated fixture: shape=class-method validation=none-reads-origin sink=addressed data=aliased
// Ground truth is the construction parameter, not a hand label.
class MessageHandler {
  onMessage(event) {
    const checkedOrigin = event.origin;
    const d = event.data;
    window.parent.postMessage(d, 'https://app.example.com');
  }
}
const handler = new MessageHandler();
window.addEventListener('message', handler.onMessage);
