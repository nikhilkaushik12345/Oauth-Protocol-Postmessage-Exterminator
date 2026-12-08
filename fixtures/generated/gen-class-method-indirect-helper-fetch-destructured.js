// v12 generated fixture: shape=class-method validation=indirect-helper sink=fetch data=destructured
// Ground truth is the construction parameter, not a hand label.
function isTrustedOrigin(origin) {
  return origin === 'https://app.example.com';
}
class MessageHandler {
  onMessage(event) {
    if (!isTrustedOrigin(event.origin)) return;
    const { token } = event.data;
    fetch('/api/apply', { method: 'POST', body: JSON.stringify(token) });
  }
}
const handler = new MessageHandler();
window.addEventListener('message', handler.onMessage);
