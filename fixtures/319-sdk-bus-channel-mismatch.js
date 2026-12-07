// The emitter forwards on 'auth' but the subscription listens on
// 'other' — no attribution: the subscriber never sees a postMessage.
const bus = {
  handlers: {},
  on(channel, fn) { this.handlers[channel] = fn; },
  emit(channel, event) { const h = this.handlers[channel]; if (h) h(event); },
};
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  bus.emit('auth', event);
});
bus.on('other', (event) => {
  document.body.innerHTML = event.data.html;
});
