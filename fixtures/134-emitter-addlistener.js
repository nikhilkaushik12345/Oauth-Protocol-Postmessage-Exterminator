// EventEmitter-style: addListener('message', fn).
const emitter = {
  addListener(type, fn) { if (type === 'message') window.addEventListener('message', fn); }
};
emitter.addListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
});
