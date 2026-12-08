// v12 generated fixture: shape=class-method validation=allowlist-includes sink=wildcard data=aliased
// Ground truth is the construction parameter, not a hand label.
const ALLOWED = ['https://app.example.com', 'https://partner.example.com'];
class MessageHandler {
  onMessage(event) {
    if (!ALLOWED.includes(event.origin)) return;
    const d = event.data;
    window.parent.postMessage(d, '*');
  }
}
const handler = new MessageHandler();
window.addEventListener('message', handler.onMessage);
