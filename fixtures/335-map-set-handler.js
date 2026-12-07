// Map table built with .set() after construction — same resolution.
const handlers = new Map();
handlers.set('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
});
window.addEventListener('message', handlers.get('message'));
