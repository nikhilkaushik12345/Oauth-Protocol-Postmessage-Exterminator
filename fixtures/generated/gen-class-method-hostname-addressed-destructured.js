// v12 generated fixture: shape=class-method validation=hostname sink=addressed data=destructured
// Ground truth is the construction parameter, not a hand label.
class MessageHandler {
  onMessage(event) {
    const host = new URL(event.origin).hostname;
    if (host !== 'app.example.com') return;
    const { token } = event.data;
    window.parent.postMessage(token, 'https://app.example.com');
  }
}
const handler = new MessageHandler();
window.addEventListener('message', handler.onMessage);
