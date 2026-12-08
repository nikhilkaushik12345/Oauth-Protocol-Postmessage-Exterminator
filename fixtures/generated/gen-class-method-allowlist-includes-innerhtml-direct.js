// v12 generated fixture: shape=class-method validation=allowlist-includes sink=innerhtml data=direct
// Ground truth is the construction parameter, not a hand label.
const ALLOWED = ['https://app.example.com', 'https://partner.example.com'];
class MessageHandler {
  onMessage(event) {
    if (!ALLOWED.includes(event.origin)) return;
    document.body.innerHTML = event.data.html;
  }
}
const handler = new MessageHandler();
window.addEventListener('message', handler.onMessage);
