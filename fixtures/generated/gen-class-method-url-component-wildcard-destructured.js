// v12 generated fixture: shape=class-method validation=url-component sink=wildcard data=destructured
// Ground truth is the construction parameter, not a hand label.
class MessageHandler {
  onMessage(event) {
    if (new URL(event.origin).protocol !== 'https:') return;
    const { token } = event.data;
    window.parent.postMessage(token, '*');
  }
}
const handler = new MessageHandler();
window.addEventListener('message', handler.onMessage);
