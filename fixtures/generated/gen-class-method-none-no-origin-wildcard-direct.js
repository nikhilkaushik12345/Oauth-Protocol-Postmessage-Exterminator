// v12 generated fixture: shape=class-method validation=none-no-origin sink=wildcard data=direct
// Ground truth is the construction parameter, not a hand label.
class MessageHandler {
  onMessage(event) {
    window.parent.postMessage(event.data, '*');
  }
}
const handler = new MessageHandler();
window.addEventListener('message', handler.onMessage);
