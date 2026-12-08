// v12 generated fixture: shape=class-method validation=hostname sink=innerhtml data=destructured
// Ground truth is the construction parameter, not a hand label.
class MessageHandler {
  onMessage(event) {
    const host = new URL(event.origin).hostname;
    if (host !== 'app.example.com') return;
    const { html } = event.data;
    document.body.innerHTML = html;
  }
}
const handler = new MessageHandler();
window.addEventListener('message', handler.onMessage);
