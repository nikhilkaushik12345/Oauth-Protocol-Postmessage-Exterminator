// v12 generated fixture: shape=class-method validation=none-reads-origin sink=wildcard data=destructured
// Ground truth is the construction parameter, not a hand label.
class MessageHandler {
  onMessage(event) {
    const checkedOrigin = event.origin;
    const { token } = event.data;
    window.parent.postMessage(token, '*');
  }
}
const handler = new MessageHandler();
window.addEventListener('message', handler.onMessage);
