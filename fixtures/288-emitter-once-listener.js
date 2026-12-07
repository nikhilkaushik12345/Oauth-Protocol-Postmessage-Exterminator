const emitter = {
  once(type, handler) { window.addEventListener(type, handler); }
};
emitter.once('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
});
