// v12 generated fixture: shape=class-method validation=exact-location-origin sink=fetch data=aliased
// Ground truth is the construction parameter, not a hand label.
class MessageHandler {
  onMessage(event) {
    if (event.origin !== window.location.origin) return;
    const d = event.data;
    fetch('/api/apply', { method: 'POST', body: JSON.stringify(d) });
  }
}
const handler = new MessageHandler();
window.addEventListener('message', handler.onMessage);
