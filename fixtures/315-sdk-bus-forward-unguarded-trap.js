// TRAP: the bus forwards event.data with NO origin check anywhere.
// The subscriber is still attributed as a listener — and still flagged:
// the bus launders nothing.
const bus = {
  handlers: {},
  on(channel, fn) { this.handlers[channel] = fn; },
  emit(channel, data) { const h = this.handlers[channel]; if (h) h(data); },
};
window.addEventListener('message', (event) => {
  bus.emit('auth', event.data);
});
bus.on('auth', (data) => {
  document.body.innerHTML = data.html;
});
