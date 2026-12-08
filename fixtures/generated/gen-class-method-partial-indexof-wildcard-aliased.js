// v12 generated fixture: shape=class-method validation=partial-indexof sink=wildcard data=aliased
// Ground truth is the construction parameter, not a hand label.
class MessageHandler {
  onMessage(event) {
    if (event.origin.indexOf('https://app.example.com') !== 0) return;
    const d = event.data;
    window.parent.postMessage(d, '*');
  }
}
const handler = new MessageHandler();
window.addEventListener('message', handler.onMessage);
