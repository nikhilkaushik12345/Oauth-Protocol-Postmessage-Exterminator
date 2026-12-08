// v12 generated fixture: shape=class-method validation=indirect-helper sink=wildcard data=aliased
// Ground truth is the construction parameter, not a hand label.
function isTrustedOrigin(origin) {
  return origin === 'https://app.example.com';
}
class MessageHandler {
  onMessage(event) {
    if (!isTrustedOrigin(event.origin)) return;
    const d = event.data;
    window.parent.postMessage(d, '*');
  }
}
const handler = new MessageHandler();
window.addEventListener('message', handler.onMessage);
