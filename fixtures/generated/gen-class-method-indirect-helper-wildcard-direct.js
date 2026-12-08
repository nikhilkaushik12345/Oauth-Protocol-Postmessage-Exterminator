// v12 generated fixture: shape=class-method validation=indirect-helper sink=wildcard data=direct
// Ground truth is the construction parameter, not a hand label.
function isTrustedOrigin(origin) {
  return origin === 'https://app.example.com';
}
class MessageHandler {
  onMessage(event) {
    if (!isTrustedOrigin(event.origin)) return;
    window.parent.postMessage(event.data, '*');
  }
}
const handler = new MessageHandler();
window.addEventListener('message', handler.onMessage);
