function register(handler) {
  window.addEventListener('message', handler);
  return handler;
}
register((event) => {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
});
