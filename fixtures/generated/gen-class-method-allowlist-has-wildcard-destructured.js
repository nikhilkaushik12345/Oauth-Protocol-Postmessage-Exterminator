// v12 generated fixture: shape=class-method validation=allowlist-has sink=wildcard data=destructured
// Ground truth is the construction parameter, not a hand label.
const ALLOWED = new Set(['https://app.example.com']);
class MessageHandler {
  onMessage(event) {
    if (!ALLOWED.has(event.origin)) return;
    const { token } = event.data;
    window.parent.postMessage(token, '*');
  }
}
const handler = new MessageHandler();
window.addEventListener('message', handler.onMessage);
