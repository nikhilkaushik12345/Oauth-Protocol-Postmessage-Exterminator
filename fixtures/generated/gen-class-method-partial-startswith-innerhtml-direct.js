// v12 generated fixture: shape=class-method validation=partial-startswith sink=innerhtml data=direct
// Ground truth is the construction parameter, not a hand label.
class MessageHandler {
  onMessage(event) {
    if (!event.origin.startsWith('https://app.example')) return;
    document.body.innerHTML = event.data.html;
  }
}
const handler = new MessageHandler();
window.addEventListener('message', handler.onMessage);
