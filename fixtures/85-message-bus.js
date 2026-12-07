// Message-bus abstraction: bus.subscribe(fn) registers the listener.
const bus = {
  subscribe(fn) { window.addEventListener('message', fn); }
};
bus.subscribe((event) => {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
});
