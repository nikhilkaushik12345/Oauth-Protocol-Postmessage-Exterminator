// v12 generated fixture: shape=class-method validation=partial-indexof sink=addressed data=destructured
// Ground truth is the construction parameter, not a hand label.
class MessageHandler {
  onMessage(event) {
    if (event.origin.indexOf('https://app.example.com') !== 0) return;
    const { token } = event.data;
    window.parent.postMessage(token, 'https://app.example.com');
  }
}
const handler = new MessageHandler();
window.addEventListener('message', handler.onMessage);
