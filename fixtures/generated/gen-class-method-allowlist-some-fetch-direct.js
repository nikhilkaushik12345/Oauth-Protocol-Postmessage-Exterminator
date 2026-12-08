// v12 generated fixture: shape=class-method validation=allowlist-some sink=fetch data=direct
// Ground truth is the construction parameter, not a hand label.
const ALLOWED = ['https://app.example.com'];
class MessageHandler {
  onMessage(event) {
    if (!ALLOWED.some((a) => a === event.origin)) return;
    fetch('/api/apply', { method: 'POST', body: JSON.stringify(event.data) });
  }
}
const handler = new MessageHandler();
window.addEventListener('message', handler.onMessage);
