// v12 generated fixture: shape=class-method validation=none-no-origin sink=innerhtml data=direct
// Ground truth is the construction parameter, not a hand label.
class MessageHandler {
  onMessage(event) {
    document.body.innerHTML = event.data.html;
  }
}
const handler = new MessageHandler();
window.addEventListener('message', handler.onMessage);
