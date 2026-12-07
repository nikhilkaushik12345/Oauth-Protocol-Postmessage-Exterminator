// SDK bus: subscribe('message', fn) — two-argument wrapper (v5).
const bus = {
  subscribe(type, fn) { window.addEventListener(type, fn); }
};
bus.subscribe('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
});
