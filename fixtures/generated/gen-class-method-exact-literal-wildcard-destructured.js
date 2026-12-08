// v12 generated fixture: shape=class-method validation=exact-literal sink=wildcard data=destructured
// Ground truth is the construction parameter, not a hand label.
class MessageHandler {
  onMessage(event) {
    if (event.origin !== 'https://app.example.com') return;
    const { token } = event.data;
    window.parent.postMessage(token, '*');
  }
}
const handler = new MessageHandler();
window.addEventListener('message', handler.onMessage);
