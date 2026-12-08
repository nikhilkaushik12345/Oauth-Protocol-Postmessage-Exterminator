// v12 generated fixture: shape=class-method validation=url-component sink=fetch data=destructured
// Ground truth is the construction parameter, not a hand label.
class MessageHandler {
  onMessage(event) {
    if (new URL(event.origin).protocol !== 'https:') return;
    const { token } = event.data;
    fetch('/api/apply', { method: 'POST', body: JSON.stringify(token) });
  }
}
const handler = new MessageHandler();
window.addEventListener('message', handler.onMessage);
