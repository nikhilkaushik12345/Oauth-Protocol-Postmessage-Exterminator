// v12 generated fixture: shape=class-method validation=url-component sink=innerhtml data=aliased
// Ground truth is the construction parameter, not a hand label.
class MessageHandler {
  onMessage(event) {
    if (new URL(event.origin).protocol !== 'https:') return;
    const d = event.data;
    document.body.innerHTML = d.html;
  }
}
const handler = new MessageHandler();
window.addEventListener('message', handler.onMessage);
