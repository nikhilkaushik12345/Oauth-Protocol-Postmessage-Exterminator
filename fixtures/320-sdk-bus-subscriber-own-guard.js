// The emitter does NOT validate, but the subscriber checks the origin
// itself — its own guard counts, the emitter's absence does not launder it.
const bus = {
  handlers: {},
  on(channel, fn) { this.handlers[channel] = fn; },
  emit(channel, event) { const h = this.handlers[channel]; if (h) h(event); },
};
window.addEventListener('message', (event) => {
  bus.emit('auth', event);
});
bus.on('auth', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
});
