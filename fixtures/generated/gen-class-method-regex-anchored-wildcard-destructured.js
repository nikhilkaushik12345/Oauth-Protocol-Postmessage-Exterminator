// v12 generated fixture: shape=class-method validation=regex-anchored sink=wildcard data=destructured
// Ground truth is the construction parameter, not a hand label.
class MessageHandler {
  onMessage(event) {
    if (!/^https:\/\/app\.example\.com$/.test(event.origin)) return;
    const { token } = event.data;
    window.parent.postMessage(token, '*');
  }
}
const handler = new MessageHandler();
window.addEventListener('message', handler.onMessage);
