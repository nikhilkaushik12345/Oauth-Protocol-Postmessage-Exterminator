// EventEmitter-style: emitter.on('message', handler).
const emitter = {
  on(type, fn) { if (type === 'message') window.addEventListener('message', fn); }
};
emitter.on('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
});
