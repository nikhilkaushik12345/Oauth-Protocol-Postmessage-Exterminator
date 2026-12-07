// Listener removed and re-added: two registrations, both exact.
function handler(event) {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
}
window.addEventListener('message', handler);
window.removeEventListener('message', handler);
window.addEventListener('message', handler);
