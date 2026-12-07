// One guarded emitter forwards on two channels via two emit spellings
// (emit + dispatch — publish is a separate v4 bus-sender rule, kept out
// of this fixture so the count stays 3 listeners / 0 senders);
// both subscribers are attributed.
const bus = {
  handlers: {},
  on(channel, fn) { this.handlers[channel] = fn; },
  emit(channel, event) { const h = this.handlers[channel]; if (h) h(event); },
  dispatch(channel, event) { const h = this.handlers[channel]; if (h) h(event); },
};
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  bus.emit('auth', event);
  bus.dispatch('notify', event);
});
bus.on('auth', (event) => {
  document.body.innerHTML = event.data.html;
});
bus.on('notify', (event) => {
  document.title = event.data.title;
});
