// v12 generated fixture: shape=class-method validation=partial-startswith sink=innerhtml data=destructured
// Ground truth is the construction parameter, not a hand label.
class MessageHandler {
  onMessage(event) {
    if (!event.origin.startsWith('https://app.example')) return;
    const { html } = event.data;
    document.body.innerHTML = html;
  }
}
const handler = new MessageHandler();
window.addEventListener('message', handler.onMessage);
