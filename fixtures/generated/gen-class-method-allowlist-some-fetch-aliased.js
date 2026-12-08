// v12 generated fixture: shape=class-method validation=allowlist-some sink=fetch data=aliased
// Ground truth is the construction parameter, not a hand label.
const ALLOWED = ['https://app.example.com'];
class MessageHandler {
  onMessage(event) {
    if (!ALLOWED.some((a) => a === event.origin)) return;
    const d = event.data;
    fetch('/api/apply', { method: 'POST', body: JSON.stringify(d) });
  }
}
const handler = new MessageHandler();
window.addEventListener('message', handler.onMessage);
