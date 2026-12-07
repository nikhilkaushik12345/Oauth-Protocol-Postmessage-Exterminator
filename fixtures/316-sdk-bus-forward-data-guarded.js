// Bus forwards event.data (not the whole event) after an exact guard.
// The subscriber cannot check the origin itself — it has no event — but
// the data only ever reaches it through the guarded emitter.
const bus = {
  handlers: {},
  on(channel, fn) { this.handlers[channel] = fn; },
  emit(channel, data) { const h = this.handlers[channel]; if (h) h(data); },
};
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  bus.emit('auth', event.data);
});
bus.on('auth', (data) => {
  document.body.innerHTML = data.html;
});
