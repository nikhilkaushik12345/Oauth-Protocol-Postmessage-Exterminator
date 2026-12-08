// v12 generated fixture: shape=class-method validation=hostname sink=innerhtml data=aliased
// Ground truth is the construction parameter, not a hand label.
class MessageHandler {
  onMessage(event) {
    const host = new URL(event.origin).hostname;
    if (host !== 'app.example.com') return;
    const d = event.data;
    document.body.innerHTML = d.html;
  }
}
const handler = new MessageHandler();
window.addEventListener('message', handler.onMessage);
