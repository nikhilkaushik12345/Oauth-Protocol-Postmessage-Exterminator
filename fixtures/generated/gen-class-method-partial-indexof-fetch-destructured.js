// v12 generated fixture: shape=class-method validation=partial-indexof sink=fetch data=destructured
// Ground truth is the construction parameter, not a hand label.
class MessageHandler {
  onMessage(event) {
    if (event.origin.indexOf('https://app.example.com') !== 0) return;
    const { token } = event.data;
    fetch('/api/apply', { method: 'POST', body: JSON.stringify(token) });
  }
}
const handler = new MessageHandler();
window.addEventListener('message', handler.onMessage);
