// v12 generated fixture: shape=class-method validation=url-component sink=wildcard data=direct
// Ground truth is the construction parameter, not a hand label.
class MessageHandler {
  onMessage(event) {
    if (new URL(event.origin).protocol !== 'https:') return;
    window.parent.postMessage(event.data, '*');
  }
}
const handler = new MessageHandler();
window.addEventListener('message', handler.onMessage);
