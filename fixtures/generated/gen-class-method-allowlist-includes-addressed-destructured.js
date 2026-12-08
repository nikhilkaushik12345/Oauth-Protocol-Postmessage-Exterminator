// v12 generated fixture: shape=class-method validation=allowlist-includes sink=addressed data=destructured
// Ground truth is the construction parameter, not a hand label.
const ALLOWED = ['https://app.example.com', 'https://partner.example.com'];
class MessageHandler {
  onMessage(event) {
    if (!ALLOWED.includes(event.origin)) return;
    const { token } = event.data;
    window.parent.postMessage(token, 'https://app.example.com');
  }
}
const handler = new MessageHandler();
window.addEventListener('message', handler.onMessage);
