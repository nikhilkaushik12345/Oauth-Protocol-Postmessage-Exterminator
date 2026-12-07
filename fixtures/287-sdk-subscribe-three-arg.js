const bus = {
  subscribe(type, handler, opts) { window.addEventListener(type, handler); }
};
bus.subscribe('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
}, { once: false });
