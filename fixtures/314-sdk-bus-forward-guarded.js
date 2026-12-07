// SDK event bus: the real listener validates the origin, then re-emits
// the MessageEvent to subscribers. The subscriber IS a listener of the
// underlying postMessage, with the bus hop recorded — and it inherits the
// emitter's exact validation.
const bus = {
  handlers: {},
  on(channel, fn) { this.handlers[channel] = fn; },
  emit(channel, event) { const h = this.handlers[channel]; if (h) h(event); },
};
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  bus.emit('auth', event);
});
bus.on('auth', (event) => {
  document.body.innerHTML = event.data.html;
});
